import { ASSESSMENT_EVAL_RETRIES } from "@/lib/constants/assessment-evals";
import {
  INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED,
  INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
} from "@/lib/constants/inngest-events";
import { listRequestableEvalRuns } from "@/lib/helpers/assessment-evals/list-requestable-eval-runs";
import { executeLoadEvalChainStateActivity } from "../../activities/assessment-evals/load-eval-chain-state";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Queued one at a time per assessment, so two runs finishing together read each
// other's terminal status. A run already requested resends under its own id.
/** Request the runs of a submitted head that were waiting on the run that just finished. */
export const assessmentEvalsAfterRunFunction = inngest.createFunction(
  {
    id: "assessment-evals-after-run",
    retries: ASSESSMENT_EVAL_RETRIES,
    concurrency: { key: "event.data.assessmentId", limit: 1 },
  },
  { event: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED },
  async ({ event, step }) => {
    const { assessmentId, headSha } = event.data;

    const state = await step.run("load-chain-state", () =>
      executeLoadEvalChainStateActivity({ assessmentId, headSha }),
    );

    const requestable = listRequestableEvalRuns({
      evals: state.evals,
      runs: state.runs,
    });
    if (requestable.length === 0) return;

    await step.sendEvent(
      "request-runs",
      requestable.map((run) => ({
        id: `eval-run-${run.runId}-${run.attempt}`,
        name: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
        data: {
          runId: run.runId,
          eval: run.eval,
          organizationId: state.organizationId,
          attempt: run.attempt,
        },
      })),
    );
  },
);
