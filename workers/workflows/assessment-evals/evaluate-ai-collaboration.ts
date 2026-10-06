import {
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
import { executeClaimEvalRunActivity } from "../../activities/assessment-evals/claim-eval-run";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executeSettleEvalRunActivity } from "../../activities/assessment-evals/settle-eval-run";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// The judge is being rebuilt on the capture layers, so every run settles as not
// assessable and the answer board says why.
/** Settle one AI-collaboration run as not assessable while the judge is rebuilt. */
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

    const claim = await step.run("claim", () =>
      executeClaimEvalRunActivity({ runId, attempt }),
    );
    if (claim === null) return;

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
