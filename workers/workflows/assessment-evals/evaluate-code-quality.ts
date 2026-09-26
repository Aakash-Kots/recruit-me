import {
  ASSESSMENT_EVAL_GLOBAL_CONCURRENCY,
  ASSESSMENT_EVAL_ORG_CONCURRENCY,
  ASSESSMENT_EVAL_RETRIES,
} from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { executeClaimEvalRunActivity } from "../../activities/assessment-evals/claim-eval-run";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executeJudgeCodeQualityActivity } from "../../activities/assessment-evals/judge-code-quality";
import { executeMeasureReviewDiffActivity } from "../../activities/assessment-evals/measure-review-diff";
import { executeStoreEvalRunResultActivity } from "../../activities/assessment-evals/store-eval-run-result";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Nothing large crosses a step: measure-diff hands on counts and the judge
// re-fetches the same compare, so a database blip in store never re-bills the
// model. The onFailure is guarded on the event's attempt, so a failure from a
// superseded attempt cannot overwrite a re-run.
/** Judge one code-quality run: claim it, measure its diff, judge and store. */
export const evaluateCodeQualityFunction = inngest.createFunction(
  {
    id: "assessment-evals-code-quality",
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
    if: `event.data.eval == '${AssessmentEval.CodeQuality}'`,
  },
  async ({ event, step }) => {
    const { runId, attempt } = event.data;

    // Null when the run is not pending or has moved on to a newer attempt.
    const claim = await step.run("claim", () =>
      executeClaimEvalRunActivity({ runId, attempt }),
    );
    if (claim === null) return;

    const measured = await step.run("measure-diff", () =>
      executeMeasureReviewDiffActivity({
        runId,
        attempt,
        assessmentId: claim.assessmentId,
        headSha: claim.headSha,
      }),
    );
    if (!measured.isReviewable) return;

    const judgement = await step.run("judge", () =>
      executeJudgeCodeQualityActivity({
        assessmentId: claim.assessmentId,
        headSha: claim.headSha,
      }),
    );

    await step.run("store", () =>
      executeStoreEvalRunResultActivity({ runId, attempt, judgement }),
    );
  },
);
