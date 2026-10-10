import {
  ASSESSMENT_EVAL_GLOBAL_CONCURRENCY,
  ASSESSMENT_EVAL_ORG_CONCURRENCY,
  ASSESSMENT_EVAL_RETRIES,
  STEERING_PROMPT_VERSION,
  STEERING_RECORD_WAIT_TIMEOUT,
} from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { executeAnswerEvalIncidentsActivity } from "../../activities/assessment-evals/answer-eval-incidents";
import { executeBuildEvalIncidentsActivity } from "../../activities/assessment-evals/build-eval-incidents";
import { executeCheckIncidentFootageActivity } from "../../activities/assessment-evals/check-incident-footage";
import { executeClaimEvalRunActivity } from "../../activities/assessment-evals/claim-eval-run";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executeListIncidentClipsActivity } from "../../activities/assessment-evals/list-incident-clips";
import { executeNarrateSteeringActivity } from "../../activities/assessment-evals/narrate-steering";
import { executeObserveIncidentClipActivity } from "../../activities/assessment-evals/observe-incident-clip";
import { executePinEvalRunInputsActivity } from "../../activities/assessment-evals/pin-eval-run-inputs";
import { executeScoreSteeringRunActivity } from "../../activities/assessment-evals/score-steering-run";
import { executeSettleEvalRunActivity } from "../../activities/assessment-evals/settle-eval-run";
import { executeStoreSteeringResultActivity } from "../../activities/assessment-evals/store-steering-result";
import { inngest } from "../inngest-client";
import { sessionRecordBuildFunction } from "../session-record/build";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Only counts, levels and the narrative cross steps; every step reloads the
// incidents by key, so step history never holds candidate evidence.
/** Judge one Steering run: build its incidents, check the footage, answer and score them, then narrate and store the levels. */
export const evaluateSteeringFunction = inngest.createFunction(
  {
    id: "assessment-evals-steering",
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
    if: `event.data.eval == '${AssessmentEval.Steering}'`,
  },
  async ({ event, step }) => {
    const { runId, attempt } = event.data;

    const claim = await step.run("claim", () =>
      executeClaimEvalRunActivity({ runId, attempt }),
    );
    if (claim === null) return;
    const { assessmentId, headSha } = claim;

    const settle = (reason: AssessmentEvalSettleReason) =>
      step.run("settle", () =>
        executeSettleEvalRunActivity({
          runId,
          attempt,
          status: AssessmentEvalRunStatus.NotAssessable,
          reason,
          promptVersion: STEERING_PROMPT_VERSION,
        }),
      );

    const record = await step.invoke("session-record", {
      function: sessionRecordBuildFunction,
      data: { assessmentId, headSha },
      timeout: STEERING_RECORD_WAIT_TIMEOUT,
    });
    if (record === null) {
      await settle(AssessmentEvalSettleReason.TooLittleAgentWork);
      return;
    }
    const { sessionRecordId } = record;

    const pinned = await step.run("pin-inputs", () =>
      executePinEvalRunInputsActivity({
        runId,
        attempt,
        assessmentId,
        headSha,
        sessionRecordId,
      }),
    );
    if (pinned === null) return;

    const built = await step.run("build-incidents", () =>
      executeBuildEvalIncidentsActivity({
        runId,
        attempt,
        sessionRecordId,
        assessmentId,
        headSha,
        codeAttempt: pinned.codeAttempt,
      }),
    );

    // Zero incidents score straight to a settle, with no model call.
    const answered =
      built.incidentCount === 0
        ? {
            failedQuoteCount: 0,
            isCostCapReached: false,
            modelId: null,
            providerSlug: null,
          }
        : await (async () => {
            const footage = await step.run("check-footage", () =>
              executeCheckIncidentFootageActivity({
                runId,
                attempt,
                sessionRecordId,
              }),
            );
            if (footage.isObservable) {
              const clips = await step.run("list-incident-clips", () =>
                executeListIncidentClipsActivity({
                  runId,
                  attempt,
                  sessionRecordId,
                  assessmentId,
                }),
              );
              // One clip per step, in turn, so each spends against what the last one billed.
              for (const clip of clips) {
                await step.run(`observe-clip-${clip.clipKey}`, () =>
                  executeObserveIncidentClipActivity({
                    runId,
                    attempt,
                    sessionRecordId,
                    assessmentId,
                    ...clip,
                  }),
                );
              }
            }
            return step.run("answer-incidents", () =>
              executeAnswerEvalIncidentsActivity({
                runId,
                attempt,
                assessmentId,
              }),
            );
          })();

    const levels = await step.run("score", () =>
      executeScoreSteeringRunActivity({
        runId,
        attempt,
        sessionRecordId,
        codeIssuesStatus: built.codeIssuesStatus,
        isCostCapReached: answered.isCostCapReached,
      }),
    );
    if (levels.status === AssessmentEvalRunStatus.NotAssessable) {
      await settle(levels.reason);
      return;
    }

    const narrative = await step.run("narrate", () =>
      executeNarrateSteeringActivity({
        runId,
        attempt,
        sessionRecordId,
        levels,
      }),
    );
    await step.run("store", () =>
      executeStoreSteeringResultActivity({
        runId,
        attempt,
        sessionRecordId,
        built,
        answered,
        levels,
        narrative,
      }),
    );
  },
);
