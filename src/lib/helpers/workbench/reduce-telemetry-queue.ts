import {
  WORKBENCH_TELEMETRY_RETRY_BASE_MS,
  WORKBENCH_TELEMETRY_RETRY_JITTER_RATIO,
  WORKBENCH_TELEMETRY_RETRY_MAX_MS,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  TelemetryQueueActionKind,
  TelemetryQueueEffectKind,
  TelemetrySendMode,
  TelemetrySendOutcomeKind,
} from "@/lib/enums/workbench";
import type { SessionEventInput } from "@/lib/schemas";
import type {
  TelemetryQueueAction,
  TelemetryQueueBatch,
  TelemetryQueueConfig,
  TelemetryQueueState,
  TelemetryQueueStep,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TrimmedEvents = {
  events: SessionEventInput[];
  droppedCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TEXT_ENCODER = new TextEncoder();

// Room for `assessmentId`, `sentAt` and the brackets around each batch's events.
const BATCH_ENVELOPE_BYTES = 256;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Heartbeats go first because they are the most redundant facts in the table;
// only once none are left does the oldest real event go.
function trimOverflow(
  events: SessionEventInput[],
  maxEvents: number,
): TrimmedEvents {
  const excess = events.length - maxEvents;
  if (excess <= 0) return { events, droppedCount: 0 };

  const droppedHeartbeats = new Set<SessionEventInput>(
    events
      .filter((event) => event.kind === AssessmentSessionEventKind.WorkbenchHeartbeat)
      .slice(0, excess),
  );
  const remaining = events.filter((event) => !droppedHeartbeats.has(event));

  return {
    events: remaining.slice(excess - droppedHeartbeats.size),
    droppedCount: excess,
  };
}

// The first event always fits, so one oversized event cannot stall the queue.
function countEventsWithinBytes(
  events: SessionEventInput[],
  maxBytes: number,
): number {
  let bytes = BATCH_ENVELOPE_BYTES;
  let count = 0;

  for (const event of events) {
    // Plus one for the comma that separates it from its neighbour.
    bytes += TEXT_ENCODER.encode(JSON.stringify(event)).length + 1;
    if (bytes > maxBytes && count > 0) break;
    count += 1;
  }

  return count;
}

function sendNextBatch(
  state: TelemetryQueueState,
  mode: TelemetrySendMode,
  config: TelemetryQueueConfig,
): TelemetryQueueStep {
  const limit =
    mode === TelemetrySendMode.Keepalive && config.beaconMaxBytes !== null
      ? Math.min(
          config.maxBatchEvents,
          countEventsWithinBytes(state.pending, config.beaconMaxBytes),
        )
      : config.maxBatchEvents;
  const rest = state.pending.slice(limit);
  // Transcript rows ride the same request, capped at the batch size so one
  // request never carries more than the ingest endpoint accepts.
  const transcript = state.pendingTranscript.slice(0, config.maxBatchEvents);
  const transcriptRest = state.pendingTranscript.slice(config.maxBatchEvents);
  const batch: TelemetryQueueBatch = {
    batchId: `batch-${state.nextBatchNumber}`,
    mode,
    events: state.pending.slice(0, limit),
    transcript,
  };

  return {
    state: {
      ...state,
      pending: rest,
      pendingTranscript: transcriptRest,
      pendingTranscriptFlush: transcriptRest.length > 0 && state.pendingTranscriptFlush,
      inFlight: batch,
      nextBatchNumber: state.nextBatchNumber + 1,
      oldestPendingAt: rest.length > 0 ? state.oldestPendingAt : null,
    },
    effect: { kind: TelemetryQueueEffectKind.Send, batch },
    droppedCount: 0,
  };
}

// A due retry goes regardless of size; otherwise a batch waits for either
// enough events or for its oldest one to have waited a full interval.
function sendIfDue(
  state: TelemetryQueueState,
  at: number,
  config: TelemetryQueueConfig,
): TelemetryQueueStep {
  const idle = { state, effect: null, droppedCount: 0 };
  if (state.stopped || state.inFlight) return idle;
  if (state.pending.length === 0 && state.pendingTranscript.length === 0) {
    return idle;
  }

  if (state.nextAttemptAt !== null) {
    return at >= state.nextAttemptAt
      ? sendNextBatch(state, TelemetrySendMode.Normal, config)
      : idle;
  }

  const isFull = state.pending.length >= config.flushEventCount;
  const isStale =
    state.oldestPendingAt !== null &&
    at - state.oldestPendingAt >= config.flushIntervalMs;

  // A turn_result closes a turn, so its rows go out at once rather than waiting
  // for the event interval, which a quiet session might never reach.
  return isFull || isStale || state.pendingTranscriptFlush
    ? sendNextBatch(state, TelemetrySendMode.Normal, config)
    : idle;
}

// Newest first, because the browser only queues the first ~64 KiB of beacons a
// page sends and the most recent seconds are the ones no other flush carried.
function toBeaconBatches(
  state: TelemetryQueueState,
  config: TelemetryQueueConfig,
): SessionEventInput[][] {
  const events = [...(state.inFlight?.events ?? []), ...state.pending];
  const newestFirst: SessionEventInput[] = [];
  let bytesLeft = config.beaconMaxBytes ?? Number.POSITIVE_INFINITY;

  for (const event of events.toReversed()) {
    const startsChunk = newestFirst.length % config.maxBatchEvents === 0;
    const cost =
      TEXT_ENCODER.encode(JSON.stringify(event)).length +
      1 +
      (startsChunk ? BATCH_ENVELOPE_BYTES : 0);
    if (cost > bytesLeft) break;

    newestFirst.push(event);
    bytesLeft -= cost;
  }

  const chunks: SessionEventInput[][] = [];
  for (let start = 0; start < newestFirst.length; start += config.maxBatchEvents) {
    chunks.push(
      newestFirst.slice(start, start + config.maxBatchEvents).toReversed(),
    );
  }

  return chunks;
}

/** Fold one transition into a telemetry queue, returning what to send next. */
export function reduceTelemetryQueue(
  state: TelemetryQueueState,
  action: TelemetryQueueAction,
  config: TelemetryQueueConfig,
): TelemetryQueueStep {
  const idle = { state, effect: null, droppedCount: 0 };

  switch (action.kind) {
    case TelemetryQueueActionKind.Enqueued: {
      if (state.stopped) return idle;

      const trimmed = trimOverflow(
        [...state.pending, action.event],
        config.maxEvents,
      );
      const step = sendIfDue(
        {
          ...state,
          pending: trimmed.events,
          oldestPendingAt: state.oldestPendingAt ?? action.at,
        },
        action.at,
        config,
      );

      return { ...step, droppedCount: trimmed.droppedCount };
    }

    // A transcript row never trims: the daemon caps the pending list at its
    // source, and losing durable rows to overflow is worse than the memory.
    case TelemetryQueueActionKind.TranscriptEnqueued: {
      if (state.stopped) return idle;

      return sendIfDue(
        {
          ...state,
          pendingTranscript: [...state.pendingTranscript, action.entry],
          pendingTranscriptFlush: state.pendingTranscriptFlush || action.flush,
        },
        action.at,
        config,
      );
    }

    case TelemetryQueueActionKind.Ticked:
      return sendIfDue(state, action.at, config);

    case TelemetryQueueActionKind.SendSettled: {
      const batch = state.inFlight;
      if (batch?.batchId !== action.batchId) return idle;

      const settled: TelemetryQueueState = {
        ...state,
        inFlight: null,
        retryAttempt: 0,
        nextAttemptAt: null,
      };

      switch (action.outcome.kind) {
        case TelemetrySendOutcomeKind.Accepted:
          return sendIfDue(settled, action.at, config);

        case TelemetrySendOutcomeKind.Drop:
          return {
            ...sendIfDue(settled, action.at, config),
            droppedCount: batch.events.length,
          };

        case TelemetrySendOutcomeKind.Stop:
          return {
            state: {
              ...settled,
              pending: [],
              pendingTranscript: [],
              pendingTranscriptFlush: false,
              oldestPendingAt: null,
              stopped: true,
            },
            effect: null,
            droppedCount: batch.events.length + state.pending.length,
          };

        // Back at the head with the ids they were first sent with, so a batch
        // that landed but lost its answer is absorbed as duplicates.
        case TelemetrySendOutcomeKind.Retry: {
          const backoffMs = Math.min(
            WORKBENCH_TELEMETRY_RETRY_BASE_MS * 2 ** state.retryAttempt,
            WORKBENCH_TELEMETRY_RETRY_MAX_MS,
          );
          const jitteredMs = Math.round(
            backoffMs * (1 + WORKBENCH_TELEMETRY_RETRY_JITTER_RATIO * action.jitter),
          );
          const retryAfterMs = Math.min(
            action.outcome.retryAfterMs ?? 0,
            WORKBENCH_TELEMETRY_RETRY_MAX_MS,
          );
          const trimmed = trimOverflow(
            [...batch.events, ...state.pending],
            config.maxEvents,
          );

          return {
            state: {
              ...state,
              pending: trimmed.events,
              // Transcript rows go back at the head, ahead of any that arrived
              // while the batch was in flight, so their order on the wire holds.
              pendingTranscript: [...batch.transcript, ...state.pendingTranscript],
              pendingTranscriptFlush:
                state.pendingTranscriptFlush || batch.transcript.length > 0,
              inFlight: null,
              retryAttempt: state.retryAttempt + 1,
              nextAttemptAt: action.at + Math.max(retryAfterMs, jitteredMs),
              oldestPendingAt: state.oldestPendingAt ?? action.at,
            },
            effect: null,
            droppedCount: trimmed.droppedCount,
          };
        }
      }
      break;
    }

    // Skips the interval and any backoff: this is the last moment the emitter
    // is sure to be around, and an early send costs nothing.
    case TelemetryQueueActionKind.FlushRequested:
      if (
        state.stopped ||
        state.inFlight ||
        (state.pending.length === 0 && state.pendingTranscript.length === 0)
      ) {
        return idle;
      }
      return sendNextBatch(state, action.mode, config);

    // The in-flight batch is resent too: its answer may never arrive, and a
    // duplicate is absorbed by the unique index.
    case TelemetryQueueActionKind.PageUnloading: {
      if (state.stopped) return idle;

      const chunks = toBeaconBatches(state, config);
      const sentCount = chunks.reduce((count, chunk) => count + chunk.length, 0);
      const queuedCount = (state.inFlight?.events.length ?? 0) + state.pending.length;

      return {
        state: {
          ...state,
          pending: [],
          pendingTranscript: [],
          pendingTranscriptFlush: false,
          inFlight: null,
          retryAttempt: 0,
          nextAttemptAt: null,
          oldestPendingAt: null,
          nextBatchNumber: state.nextBatchNumber + chunks.length,
        },
        // Beacons are the browser's path, which never carries transcript rows;
        // the daemon drains on stop instead, so nothing durable is lost here.
        effect:
          chunks.length > 0
            ? {
                kind: TelemetryQueueEffectKind.SendChunks,
                batches: chunks.map((events, index) => ({
                  batchId: `batch-${state.nextBatchNumber + index}`,
                  mode: TelemetrySendMode.Beacon,
                  events,
                  transcript: [],
                })),
              }
            : null,
        droppedCount: queuedCount - sentCount,
      };
    }
  }

  return idle;
}
