import { ASSESSMENT_EVAL_RETRIES } from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED } from "@/lib/constants/inngest-events";
import { listRequestableEvalRuns } from "@/lib/helpers/assessment-evals/list-requestable-eval-runs";
import { toEvalRunRequestedEvent } from "@/lib/helpers/assessment-evals/to-eval-run-requested-event";
import { executeCreateEvalRunsActivity } from "../../activities/assessment-evals/create-eval-runs";
import { executeLoadEvalOrchestrationContextActivity } from "../../activities/assessment-evals/load-eval-orchestration-context";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Creation is idempotent on (assessment, eval, head), and the run event ids are
// keyed on run and attempt, so a replayed orchestration inserts nothing and
// resends nothing new. A run waiting on an upstream is left to the after-run.
/** Turn one submission into a run per pinned eval and request the pending ones whose upstreams settled. */
export const runEvalsFunction = inngest.createFunction(
  {
    id: "assessment-evals-run",
    retries: ASSESSMENT_EVAL_RETRIES,
    singleton: { key: "event.data.assessmentId", mode: "skip" },
  },
  { event: INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED },
  async ({ event, step }) => {
    const { assessmentId, headSha } = event.data;

    const context = await step.run("load-context", () =>
      executeLoadEvalOrchestrationContextActivity({ assessmentId, headSha }),
    );

    const created = await step.run("create-runs", () =>
      executeCreateEvalRunsActivity({ context }),
    );

    const requestable = listRequestableEvalRuns({
      evals: context.evals,
      runs: created.runs,
    });
    if (requestable.length === 0) return;

    await step.sendEvent(
      "request-runs",
      requestable.map((run) =>
        toEvalRunRequestedEvent({
          run,
          organizationId: created.organizationId,
        }),
      ),
    );
  },
);
