import { INNGEST_EVENT_WORKBENCH_METRICS_ROLLUP } from "@/lib/constants/inngest-events";
import {
  WORKBENCH_METRICS_ROLLUP_DEBOUNCE,
  WORKBENCH_METRICS_ROLLUP_MAX_WAIT,
  WORKBENCH_METRICS_ROLLUP_RETRIES,
} from "@/lib/constants/workbench";
import { executeRollupWorkbenchMetricsActivity } from "../../activities/workbench/rollup-workbench-metrics";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Every accepted telemetry batch enqueues this, so the debounce is what makes it
// affordable: keyed on the assessment, it collapses a burst of batches into one
// recompute that runs once the candidate has paused for the debounce period, or
// once the max wait passes if they never pause.
/** Recompute an assessment's workbench rollup once its telemetry settles. */
export const rollupWorkbenchMetricsFunction = inngest.createFunction(
  {
    id: "workbench-rollup-metrics",
    retries: WORKBENCH_METRICS_ROLLUP_RETRIES,
    debounce: {
      key: "event.data.assessmentId",
      period: WORKBENCH_METRICS_ROLLUP_DEBOUNCE,
      timeout: WORKBENCH_METRICS_ROLLUP_MAX_WAIT,
    },
  },
  { event: INNGEST_EVENT_WORKBENCH_METRICS_ROLLUP },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    await step.run("recompute", () =>
      executeRollupWorkbenchMetricsActivity({ assessmentId }),
    );
  },
);
