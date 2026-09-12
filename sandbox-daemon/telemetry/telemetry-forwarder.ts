import {
  WORKBENCH_DAEMON_TELEMETRY_BUFFER_MAX_EVENTS,
  WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT,
  WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
  WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
} from "@/lib/constants/workbench";
import { classifyTelemetryResponse } from "@/lib/helpers/workbench/classify-telemetry-response";
import { createTelemetryQueue } from "@/lib/helpers/workbench/create-telemetry-queue";
import type {
  TelemetryQueue,
  TelemetryQueueConfig,
} from "@/lib/types/workbench";
import type { HonoClient } from "../hono-client/hono-client.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateTelemetryForwarderInput = {
  client: HonoClient;
};

/** The daemon's outbound session events: queue them now, flush them on the way out. */
export type TelemetryForwarder = {
  track: TelemetryQueue["track"];
  /** Queue one durable transcript row to ride the next batch alongside the events. */
  trackTranscript: TelemetryQueue["trackTranscript"];
  /** Send what is left, then stop the timers; resolves even if the API is down. */
  stop: () => Promise<void>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// No byte budget: the daemon never sends from a page that is going away, so
// only the batch-size cap bounds a request.
const DAEMON_TELEMETRY_QUEUE_CONFIG: TelemetryQueueConfig = {
  flushEventCount: WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT,
  flushIntervalMs: WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
  maxEvents: WORKBENCH_DAEMON_TELEMETRY_BUFFER_MAX_EVENTS,
  maxBatchEvents: WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
  beaconMaxBytes: null,
};

// /////////////////////////////////////////////
/* Forwarder */
// /////////////////////////////////////////////

// The same queue the workbench page runs, so a Hono outage costs the daemon
// nothing but memory: the backlog resends with its ids, and ingest dedupes it.
/** Start the queue that carries terminal, push and boot events to the API. */
export function createTelemetryForwarder({
  client,
}: CreateTelemetryForwarderInput): TelemetryForwarder {
  const queue = createTelemetryQueue({
    config: DAEMON_TELEMETRY_QUEUE_CONFIG,
    transport: async (batch) =>
      classifyTelemetryResponse(
        await client.postTelemetry({
          sentAt: new Date().toISOString(),
          events: batch.events,
          // The agent runtime queues its durable transcript rows on the same
          // queue, so they ride this batch beside the behavioral events.
          transcript: batch.transcript,
        }),
      ),
    onDropped: (droppedCount) => {
      console.error(`[telemetry] dropped ${droppedCount} events`);
    },
  });

  return {
    track: queue.track,
    trackTranscript: queue.trackTranscript,
    stop: async () => {
      await queue.drain();
      queue.dispose();
    },
  };
}
