import {
  ASSESSMENT_EVAL_AI_SETTLE_POLL_MS,
  ASSESSMENT_EVAL_AI_SETTLE_POLL_ROUNDS,
  ASSESSMENT_EVAL_GLOBAL_CONCURRENCY,
  ASSESSMENT_EVAL_ORG_CONCURRENCY,
  ASSESSMENT_EVAL_RETRIES,
} from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import type {
  AiCollaborationSessionOutcome,
  AiCollaborationWindowList,
} from "@/lib/types/assessment-evals";
import { executeClaimEvalRunActivity } from "../../activities/assessment-evals/claim-eval-run";
import { executeDigestAiCollaborationWindowActivity } from "../../activities/assessment-evals/digest-ai-collaboration-window";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executeJudgeAiCollaborationActivity } from "../../activities/assessment-evals/judge-ai-collaboration";
import { executeListAiCollaborationSessionsActivity } from "../../activities/assessment-evals/list-ai-collaboration-sessions";
import { executeListAiCollaborationWindowsActivity } from "../../activities/assessment-evals/list-ai-collaboration-windows";
import { executeReadAiCollaborationSettleStateActivity } from "../../activities/assessment-evals/read-ai-collaboration-settle-state";
import { executeRollUpAiCollaborationSessionActivity } from "../../activities/assessment-evals/roll-up-ai-collaboration-session";
import { executeSettleEvalRunActivity } from "../../activities/assessment-evals/settle-eval-run";
import { executeStoreEvalRunResultActivity } from "../../activities/assessment-evals/store-eval-run-result";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Map then reduce: each session is cut into windows, each window digested in its
// own step, and the window digests rolled up per session. Digests are stored, so
// only keys, flags and counts cross a step and session text never enters run state.
/** Judge one AI-collaboration run: claim it, let telemetry settle, digest each session's windows, roll up, judge and store. */
export const evaluateAiCollaborationFunction = inngest.createFunction(
  {
    id: "assessment-evals-ai-collaboration",
    retries: ASSESSMENT_EVAL_RETRIES,
    concurrency: [
      {
        key: "event.data.organizationId",
        limit: ASSESSMENT_EVAL_ORG_CONCURRENCY,
      },
      { limit: ASSESSMENT_EVAL_GLOBAL_CONCURRENCY },
    ],
    singleton: { key: "event.data.runId", mode: "skip" },
    onFailure: async ({ event }) => {
      await executeFailEvalRunActivity({
        runId: event.data.event.data.runId,
        attempt: event.data.event.data.attempt,
        error: event.data.error.message,
      });
    },
  },
  {
    event: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
    if: `event.data.eval == '${AssessmentEval.AiCollaboration}'`,
  },
  async ({ event, step }) => {
    const { runId, attempt } = event.data;

    // Claimed first, so a stale attempt exits before it waits out the grace.
    const claim = await step.run("claim", () =>
      executeClaimEvalRunActivity({ runId, attempt }),
    );
    if (claim === null) return;
    const { assessmentId } = claim;

    // The last telemetry batch can land after submit. A re-run finds the
    // settle time already past and carries straight on.
    const { settleAt } = await step.run("read-settle-state-0", () =>
      executeReadAiCollaborationSettleStateActivity({ assessmentId }),
    );
    await step.sleepUntil("await-late-telemetry", settleAt);

    // The final reasoning run can be skipped behind a scheduled one, so the wait
    // is bounded; the judge is told when the narrative it reads is not final.
    for (let round = 1; round <= ASSESSMENT_EVAL_AI_SETTLE_POLL_ROUNDS; round += 1) {
      const state = await step.run(`read-settle-state-${round}`, () =>
        executeReadAiCollaborationSettleStateActivity({ assessmentId }),
      );
      if (state.isFinalSnapshotSettled) break;
      await step.sleep(`await-derived-${round}`, ASSESSMENT_EVAL_AI_SETTLE_POLL_MS);
    }

    const list = await step.run("list-sessions", () =>
      executeListAiCollaborationSessionsActivity({ assessmentId }),
    );

    if (list.promptCount === 0) {
      await step.run("settle", () =>
        executeSettleEvalRunActivity({
          runId,
          attempt,
          status: AssessmentEvalRunStatus.NotAssessable,
          reason: AssessmentEvalSettleReason.NoCapturedPrompts,
        }),
      );
      return;
    }

    // In turn rather than fanned out, so one run never holds many model calls
    // open at once; a window or rollup whose retries are spent is left out and
    // counted, and the judge is told how much of each session it reads.
    let sessions: AiCollaborationSessionOutcome[] = [];
    for (const { agentSessionId, promptCount } of list.sessions) {
      let windowList: AiCollaborationWindowList = { windowKeys: [], omittedWindowCount: 0 };
      try {
        windowList = await step.run(`list-windows-${agentSessionId}`, () =>
          executeListAiCollaborationWindowsActivity({ assessmentId, agentSessionId }),
        );
      } catch {
        // Left with no windows, the session is reported as undigested.
      }

      let digestedWindowCount = 0;
      for (const windowKey of windowList.windowKeys) {
        try {
          const isDigested = await step.run(
            `digest-window-${agentSessionId}-${windowKey}`,
            () =>
              executeDigestAiCollaborationWindowActivity({
                runId,
                attempt,
                assessmentId,
                agentSessionId,
                windowKey,
              }),
          );
          if (isDigested) digestedWindowCount += 1;
        } catch {
          // An undigested window is counted against the session's coverage.
        }
      }

      let isRolledUp = false;
      if (digestedWindowCount > 0) {
        try {
          isRolledUp = await step.run(`roll-up-session-${agentSessionId}`, () =>
            executeRollUpAiCollaborationSessionActivity({
              runId,
              attempt,
              assessmentId,
              agentSessionId,
              totalWindowCount: windowList.windowKeys.length + windowList.omittedWindowCount,
            }),
          );
        } catch {
          // A session with no rollup is reported as undigested.
        }
      }

      sessions = [
        ...sessions,
        {
          agentSessionId,
          promptCount,
          windowCount: windowList.windowKeys.length,
          digestedWindowCount,
          omittedWindowCount: windowList.omittedWindowCount,
          isRolledUp,
        },
      ];
    }

    const judgement = await step.run("judge", () =>
      executeJudgeAiCollaborationActivity({
        runId,
        attempt,
        assessmentId,
        sessions,
        sessionCounts: {
          omittedSessionCount: list.omittedSessionCount,
          unpromptedSessionCount: list.unpromptedSessionCount,
          promptCount: list.promptCount,
        },
      }),
    );

    await step.run("store", () =>
      executeStoreEvalRunResultActivity({ runId, attempt, judgement }),
    );
  },
);
