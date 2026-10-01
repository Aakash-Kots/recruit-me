import { recomputeActivityMetrics } from "@/server/services/workbench/recompute-activity-metrics";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RollupActivityMetricsActivityInput = {
  assessmentId: string;
};

// Counts and a watermark only: the row itself stays in the database, never the
// step history Inngest caps at 4 MiB.
type RollupActivityMetricsActivityResult = {
  eventCount: number;
  computedThroughReceivedAt: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_OP_RESULT: RollupActivityMetricsActivityResult = {
  eventCount: 0,
  computedThroughReceivedAt: null,
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Recompute one assessment's activity metrics rollup from its raw telemetry. */
export async function executeRollupActivityMetricsActivity({
  assessmentId,
}: RollupActivityMetricsActivityInput): Promise<RollupActivityMetricsActivityResult> {
  try {
    const result = await recomputeActivityMetrics({ assessmentId });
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
