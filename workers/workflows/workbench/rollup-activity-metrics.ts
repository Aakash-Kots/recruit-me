import { INNGEST_EVENT_ACTIVITY_METRICS_ROLLUP } from "@/lib/constants/inngest-events";
import {
  ACTIVITY_METRICS_ROLLUP_DEBOUNCE,
  ACTIVITY_METRICS_ROLLUP_MAX_WAIT,
  ACTIVITY_METRICS_ROLLUP_RETRIES,
} from "@/lib/constants/workbench";
import { executeRollupActivityMetricsActivity } from "../../activities/workbench/rollup-activity-metrics";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Every accepted telemetry batch enqueues this, so the debounce is what makes it
// affordable: keyed on the assessment, it collapses a burst of batches into one
// recompute that runs once the candidate has paused for the debounce period, or
// once the max wait passes if they never pause.
/** Recompute an assessment's activity metrics rollup once its telemetry settles. */
export const rollupActivityMetricsFunction = inngest.createFunction(
  {
    id: "assessment-rollup-activity-metrics",
    retries: ACTIVITY_METRICS_ROLLUP_RETRIES,
    debounce: {
      key: "event.data.assessmentId",
      period: ACTIVITY_METRICS_ROLLUP_DEBOUNCE,
      timeout: ACTIVITY_METRICS_ROLLUP_MAX_WAIT,
    },
  },
  { event: INNGEST_EVENT_ACTIVITY_METRICS_ROLLUP },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    await step.run("recompute", () =>
      executeRollupActivityMetricsActivity({ assessmentId }),
    );
  },
);
