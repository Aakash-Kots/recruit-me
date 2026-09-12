import { recomputeWorkbenchMetrics } from "@/server/services/workbench/recompute-workbench-metrics";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RollupWorkbenchMetricsActivityInput = {
  assessmentId: string;
};

// Counts and a watermark only: the row itself stays in the database, never the
// step history Inngest caps at 4 MiB.
type RollupWorkbenchMetricsActivityResult = {
  eventCount: number;
  computedThroughReceivedAt: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_OP_RESULT: RollupWorkbenchMetricsActivityResult = {
  eventCount: 0,
  computedThroughReceivedAt: null,
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Recompute one assessment's workbench rollup from its raw telemetry. */
export async function executeRollupWorkbenchMetricsActivity({
  assessmentId,
}: RollupWorkbenchMetricsActivityInput): Promise<RollupWorkbenchMetricsActivityResult> {
  try {
    const result = await recomputeWorkbenchMetrics({ assessmentId });
    if (!result) return NO_OP_RESULT;

    return {
      eventCount: result.eventCount,
      computedThroughReceivedAt:
        result.metrics.computedThroughReceivedAt?.toISOString() ?? null,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
