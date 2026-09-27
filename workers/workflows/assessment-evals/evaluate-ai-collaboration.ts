import {
  ASSESSMENT_EVAL_GLOBAL_CONCURRENCY,
  ASSESSMENT_EVAL_ORG_CONCURRENCY,
  ASSESSMENT_EVAL_RETRIES,
} from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import {
  AiCollaborationWindowDigestOutcome,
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
  async ({ event, step, logger }) => {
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

    // In turn, so a run never holds many model calls open; a window or rollup whose
    // retries are spent is logged, left out and counted for the judge's coverage.
    let sessions: AiCollaborationSessionOutcome[] = [];
    for (const { agentSessionId, promptCount } of list.sessions) {
      let windowList: AiCollaborationWindowList = {
        watermark: null,
        windows: [],
        omittedWindowCount: 0,
      };
      try {
        windowList = await step.run(`list-windows-${agentSessionId}`, () =>
          executeListAiCollaborationWindowsActivity({ assessmentId, agentSessionId }),
        );
      } catch (error) {
        // Left with no windows, the session is reported as undigested.
        logger.warn("AI-collaboration window list failed", {
          runId,
          attempt,
          agentSessionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      const { watermark, windows, omittedWindowCount } = windowList;
      let digestedWindowCount = 0;
      // A session that recorded nothing has no watermark and no windows.
      if (watermark !== null) {
        for (const [index, bounds] of windows.entries()) {
          const windowKey = bounds.key;
          try {
            const outcome = await step.run(
              `digest-window-${agentSessionId}-${windowKey}`,
              () =>
                executeDigestAiCollaborationWindowActivity({
                  runId,
                  attempt,
                  assessmentId,
                  agentSessionId,
                  watermark,
                  bounds,
                  windowNumber: index + 1,
                  windowCount: windows.length,
                  omittedWindowCount,
                }),
            );
            if (
              outcome === AiCollaborationWindowDigestOutcome.Digested ||
              outcome === AiCollaborationWindowDigestOutcome.DigestedFromFullLoad
            ) {
              digestedWindowCount += 1;
            }
            if (outcome !== AiCollaborationWindowDigestOutcome.Digested) {
              logger.warn("AI-collaboration window digest", {
                runId,
                attempt,
                agentSessionId,
                windowKey,
                outcome,
              });
            }
          } catch (error) {
            // An undigested window is counted against the session's coverage.
            logger.warn("AI-collaboration window digest failed", {
              runId,
              attempt,
              agentSessionId,
              windowKey,
              error: error instanceof Error ? error.message : String(error),
            });
          }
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
              totalWindowCount: windows.length + omittedWindowCount,
            }),
          );
        } catch (error) {
          // A session with no rollup is reported as undigested.
          logger.warn("AI-collaboration session rollup failed", {
            runId,
            attempt,
            agentSessionId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      sessions = [
        ...sessions,
        {
          agentSessionId,
          promptCount,
          windowCount: windows.length,
          digestedWindowCount,
          omittedWindowCount,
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
