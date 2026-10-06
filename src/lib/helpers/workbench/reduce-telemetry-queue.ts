import {
  WORKBENCH_TELEMETRY_RETRY_BASE_MS,
  WORKBENCH_TELEMETRY_RETRY_JITTER_RATIO,
  WORKBENCH_TELEMETRY_RETRY_MAX_MS,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  TelemetryQueueActionKind,
  TelemetryQueueEffectKind,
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
      .filter(
        (event) => event.kind === AssessmentSessionEventKind.WorkbenchHeartbeat,
      )
      .slice(0, excess),
  );
  const remaining = events.filter((event) => !droppedHeartbeats.has(event));

  return {
    events: remaining.slice(excess - droppedHeartbeats.size),
    droppedCount: excess,
  };
}

function sendNextBatch(
  state: TelemetryQueueState,
  config: TelemetryQueueConfig,
): TelemetryQueueStep {
  const rest = state.pending.slice(config.maxBatchEvents);
  const batch: TelemetryQueueBatch = {
    batchId: `batch-${state.nextBatchNumber}`,
    events: state.pending.slice(0, config.maxBatchEvents),
  };

  return {
    state: {
      ...state,
      pending: rest,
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
  if (state.pending.length === 0) return idle;

  if (state.nextAttemptAt !== null) {
    return at >= state.nextAttemptAt ? sendNextBatch(state, config) : idle;
  }

  const isFull = state.pending.length >= config.flushEventCount;
  const isStale =
    state.oldestPendingAt !== null &&
    at - state.oldestPendingAt >= config.flushIntervalMs;

  return isFull || isStale ? sendNextBatch(state, config) : idle;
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
            backoffMs *
              (1 + WORKBENCH_TELEMETRY_RETRY_JITTER_RATIO * action.jitter),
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
      if (state.stopped || state.inFlight || state.pending.length === 0) {
        return idle;
      }
      return sendNextBatch(state, config);
  }

  return idle;
}
