import { WORKBENCH_TELEMETRY_TICK_INTERVAL_MS } from "@/lib/constants/workbench";
import {
  AgentTranscriptEntryKind,
  TelemetryQueueActionKind,
  TelemetryQueueEffectKind,
  TelemetrySendMode,
  TelemetrySendOutcomeKind,
} from "@/lib/enums/workbench";
import { reduceTelemetryQueue } from "@/lib/helpers/workbench/reduce-telemetry-queue";
import type { AgentTranscriptEntryInput, SessionEventInput } from "@/lib/schemas";
import type {
  CreateTelemetryQueueInput,
  SessionEventDraft,
  TelemetryQueue,
  TelemetryQueueAction,
  TelemetryQueueBatch,
  TelemetryQueueState,
  TelemetrySendOutcome,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Holds no reference to `fetch` or `navigator`: the transport is the only way
// out, so the same queue runs in the browser and in the sandbox daemon.
/** Start a telemetry queue that batches tracked events and sends them itself. */
export function createTelemetryQueue({
  config,
  transport,
  onDropped,
}: CreateTelemetryQueueInput): TelemetryQueue {
  let state: TelemetryQueueState = {
    pending: [],
    pendingTranscript: [],
    pendingTranscriptFlush: false,
    inFlight: null,
    retryAttempt: 0,
    nextAttemptAt: null,
    oldestPendingAt: null,
    nextBatchNumber: 0,
    stopped: false,
  };
  let inFlightSend: Promise<TelemetrySendOutcome> | null = null;

  const send = async (
    batch: TelemetryQueueBatch,
  ): Promise<TelemetrySendOutcome> => {
    const outcome = await transport(batch).catch(
      (): TelemetrySendOutcome => ({
        kind: TelemetrySendOutcomeKind.Retry,
        retryAfterMs: null,
      }),
    );
    inFlightSend = null;
    dispatch({
      kind: TelemetryQueueActionKind.SendSettled,
      batchId: batch.batchId,
      outcome,
      at: Date.now(),
      jitter: Math.random(),
    });
    return outcome;
  };

  // Returns the send it started, if any, so `drain` can wait on exactly that one.
  const dispatch = (
    action: TelemetryQueueAction,
  ): Promise<TelemetrySendOutcome> | null => {
    const step = reduceTelemetryQueue(state, action, config);
    state = step.state;
    if (step.droppedCount > 0) onDropped(step.droppedCount);
    if (!step.effect) return null;

    switch (step.effect.kind) {
      case TelemetryQueueEffectKind.Send:
        inFlightSend = send(step.effect.batch);
        return inFlightSend;

      // Nobody is left to read these answers: the page is already going away.
      case TelemetryQueueEffectKind.SendChunks:
        for (const batch of step.effect.batches) {
          void transport(batch).catch(() => undefined);
        }
        return null;
    }
  };

  const tick = setInterval(
    () => dispatch({ kind: TelemetryQueueActionKind.Ticked, at: Date.now() }),
    WORKBENCH_TELEMETRY_TICK_INTERVAL_MS,
  );

  return {
    track: (draft: SessionEventDraft, occurredAt = new Date()) => {
      // Stamped once, here, so every resend of this event carries the same id.
      const event: SessionEventInput = {
        ...draft,
        clientEventId: crypto.randomUUID(),
        occurredAt: occurredAt.toISOString(),
      };
      dispatch({ kind: TelemetryQueueActionKind.Enqueued, event, at: Date.now() });
    },

    // A turn_result closes a turn, so it forces the batch out; every other row
    // rides the next send the events trigger, one round trip for both.
    trackTranscript: (entry: AgentTranscriptEntryInput) => {
      dispatch({
        kind: TelemetryQueueActionKind.TranscriptEnqueued,
        entry,
        flush: entry.entry.kind === AgentTranscriptEntryKind.TurnResult,
        at: Date.now(),
      });
    },

    drain: async () => {
      for (;;) {
        const pendingSend =
          inFlightSend ??
          dispatch({
            kind: TelemetryQueueActionKind.FlushRequested,
            mode: TelemetrySendMode.Normal,
          });
        if (!pendingSend) return;

        const outcome = await pendingSend;
        if (outcome.kind !== TelemetrySendOutcomeKind.Accepted) return;
      }
    },

    flushKeepalive: () => {
      dispatch({
        kind: TelemetryQueueActionKind.FlushRequested,
        mode: TelemetrySendMode.Keepalive,
      });
    },

    unload: () => {
      dispatch({ kind: TelemetryQueueActionKind.PageUnloading });
    },

    dispose: () => clearInterval(tick),
  };
}
