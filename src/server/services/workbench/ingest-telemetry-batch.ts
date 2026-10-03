import type {
  AgentTranscriptEntryInput,
  SessionEventInput,
} from "@/lib/schemas";
import type {
  SessionEventEmitter,
  SessionEventIngestResult,
} from "@/lib/types/workbench";
import { db } from "@/server/db/client";
import { recordAgentTranscript } from "@/server/services/workbench/record-agent-transcript";
import { recordSessionEvents } from "@/server/services/workbench/record-session-events";
import { sendActivityMetricsRollup } from "@/server/services/workbench/send-activity-metrics-rollup";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IngestTelemetryBatchInput = {
  emitter: SessionEventEmitter;
  events: SessionEventInput[];
  transcript: AgentTranscriptEntryInput[];
  sentAt: Date;
  receivedAt: Date;
  /** Events the edge already rejected at parse time, folded into the result. */
  preRejectedCount: number;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One transaction so a session's events and its transcript rows land together:
// the browser never sees a rollup a stored row cannot explain. The rollup runs
// after commit so it never works against state the batch has not yet written.
/** Store one emitter's telemetry batch, then enqueue a metrics rollup when it accepted anything. */
export async function ingestTelemetryBatch({
  emitter,
  events,
  transcript,
  sentAt,
  receivedAt,
  preRejectedCount,
}: IngestTelemetryBatchInput): Promise<SessionEventIngestResult> {
  const { assessmentId } = emitter;

  const ingest = await db.transaction(async (tx) => {
    const result = await recordSessionEvents({
      emitter,
      events,
      sentAt,
      receivedAt,
      preRejectedCount,
      database: tx,
    });
    await recordAgentTranscript({
      sandboxAssessmentId: assessmentId,
      entries: transcript,
      database: tx,
    });
    return result;
  });

  if (ingest.acceptedCount > 0) {
    await sendActivityMetricsRollup({ assessmentId, receivedAt });
  }

  return ingest;
}
