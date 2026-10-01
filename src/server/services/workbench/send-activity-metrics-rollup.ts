import { INNGEST_EVENT_ACTIVITY_METRICS_ROLLUP } from "@/lib/constants/inngest-events";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SendActivityMetricsRollupInput = {
  assessmentId: string;
  /** The batch's receive time, so a minute of activity collapses to one enqueue. */
  receivedAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_MINUTE = 60_000;

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Bucketing the send id by the minute bounds how often a recompute is enqueued;
// the function's debounce then collapses a minute's bursts to one run. This runs
// after the ingest transaction commits and must never fail it, so a transient
// Inngest error is logged and swallowed — the next batch re-enqueues anyway.
/** Enqueue an assessment's activity metrics rollup after a telemetry batch commits. */
export async function sendActivityMetricsRollup({
  assessmentId,
  receivedAt,
}: SendActivityMetricsRollupInput): Promise<void> {
  const minuteBucket = Math.floor(
    receivedAt.getTime() / MILLISECONDS_PER_MINUTE,
  );
  try {
    await inngest.send({
      id: `activity-metrics-rollup-${assessmentId}-${minuteBucket}`,
      name: INNGEST_EVENT_ACTIVITY_METRICS_ROLLUP,
      data: { assessmentId },
    });
  } catch (error) {
    console.error("Failed to enqueue activity metrics rollup", {
      assessmentId,
      error,
    });
  }
}
