import {
  ASSESSMENT_EVAL_GLOBAL_CONCURRENCY,
  ASSESSMENT_EVAL_ORG_CONCURRENCY,
  ASSESSMENT_EVAL_RETRIES,
  STEERING_RECORD_WAIT_TIMEOUT,
} from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { executeBuildEvalIncidentsActivity } from "../../activities/assessment-evals/build-eval-incidents";
import { executeClaimEvalRunActivity } from "../../activities/assessment-evals/claim-eval-run";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executePinEvalRunInputsActivity } from "../../activities/assessment-evals/pin-eval-run-inputs";
import { executeSettleEvalRunActivity } from "../../activities/assessment-evals/settle-eval-run";
import { inngest } from "../inngest-client";
import { sessionRecordBuildFunction } from "../session-record/build";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// The judge is being rebuilt on the capture layers: a run pins its inputs and
// stores its incidents, then still settles as not assessable until it judges them.
/** Build one steering run's incidents from its session record, then settle it while the judge is rebuilt. */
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

    const built = await step.invoke("session-record", {
      function: sessionRecordBuildFunction,
      data: { assessmentId, headSha },
      timeout: STEERING_RECORD_WAIT_TIMEOUT,
    });
    if (built !== null) {
      const { sessionRecordId } = built;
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

      await step.run("build-incidents", () =>
        executeBuildEvalIncidentsActivity({
          runId,
          attempt,
          sessionRecordId,
          assessmentId,
          headSha,
          codeAttempt: pinned.codeAttempt,
        }),
      );
    }

    await step.run("settle", () =>
      executeSettleEvalRunActivity({
        runId,
        attempt,
        status: AssessmentEvalRunStatus.NotAssessable,
        reason: AssessmentEvalSettleReason.BeingRebuilt,
      }),
    );
  },
);
