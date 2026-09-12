import { describe, expect, test } from "vitest";
import {
  WORKBENCH_DAEMON_TELEMETRY_BUFFER_MAX_EVENTS,
  WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT,
  WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
  WORKBENCH_TELEMETRY_BEACON_MAX_BYTES,
  WORKBENCH_TELEMETRY_FLUSH_EVENT_COUNT,
  WORKBENCH_TELEMETRY_FLUSH_INTERVAL_MS,
  WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
  WORKBENCH_TELEMETRY_QUEUE_MAX_EVENTS,
  WORKBENCH_TELEMETRY_RETRY_BASE_MS,
  WORKBENCH_TELEMETRY_RETRY_MAX_MS,
} from "@/lib/constants/workbench";
import {
  AgentMessageRole,
  AgentTranscriptEntryKind,
  AgentTurnOutcome,
  AssessmentSessionEventKind,
  TelemetryQueueActionKind,
  TelemetryQueueEffectKind,
  TelemetrySendMode,
  TelemetrySendOutcomeKind,
} from "@/lib/enums/workbench";
import { reduceTelemetryQueue } from "@/lib/helpers/workbench/reduce-telemetry-queue";
import type { AgentTranscriptEntryInput, SessionEventInput } from "@/lib/schemas";
import type {
  TelemetryQueueAction,
  TelemetryQueueConfig,
  TelemetryQueueState,
  TelemetryQueueStep,
  TelemetrySendOutcome,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BROWSER_CONFIG: TelemetryQueueConfig = {
  flushEventCount: WORKBENCH_TELEMETRY_FLUSH_EVENT_COUNT,
  flushIntervalMs: WORKBENCH_TELEMETRY_FLUSH_INTERVAL_MS,
  maxEvents: WORKBENCH_TELEMETRY_QUEUE_MAX_EVENTS,
  maxBatchEvents: WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
  beaconMaxBytes: WORKBENCH_TELEMETRY_BEACON_MAX_BYTES,
};

const DAEMON_CONFIG: TelemetryQueueConfig = {
  flushEventCount: WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT,
  flushIntervalMs: WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
  maxEvents: WORKBENCH_DAEMON_TELEMETRY_BUFFER_MAX_EVENTS,
  maxBatchEvents: WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
  beaconMaxBytes: null,
};

const EMPTY_STATE: TelemetryQueueState = {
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

const START_AT = 1_000_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toClientEventId(index: number): string {
  return `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`;
}

function toVisibilityEvent(index: number): SessionEventInput {
  return {
    clientEventId: toClientEventId(index),
    occurredAt: new Date(START_AT + index).toISOString(),
    kind: AssessmentSessionEventKind.VisibilityChanged,
    worktreeId: null,
    agentSessionId: null,
    payload: { visible: index % 2 === 0 },
  };
}

function toHeartbeatEvent(index: number): SessionEventInput {
  return {
    clientEventId: toClientEventId(index),
    occurredAt: new Date(START_AT + index).toISOString(),
    kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
    worktreeId: null,
    agentSessionId: null,
    payload: { visible: true, focused: true, activeSurface: null },
  };
}

function toPromptEvent(index: number, text: string): SessionEventInput {
  return {
    clientEventId: toClientEventId(index),
    occurredAt: new Date(START_AT + index).toISOString(),
    kind: AssessmentSessionEventKind.PromptSubmitted,
    worktreeId: "worktree-1",
    agentSessionId: "session-1",
    payload: {
      text,
      textTruncated: false,
      charCount: text.length,
      wordCount: 1,
      composeMs: 0,
      pastedCharCount: 0,
    },
  };
}

function toUserPromptEntry(ordinal: number): AgentTranscriptEntryInput {
  return {
    agentSessionId: "session-1",
    ordinal,
    role: AgentMessageRole.User,
    occurredAt: new Date(START_AT + ordinal).toISOString(),
    entry: {
      kind: AgentTranscriptEntryKind.UserPrompt,
      text: `prompt ${ordinal}`,
    },
  };
}

function toTurnResultEntry(ordinal: number): AgentTranscriptEntryInput {
  return {
    agentSessionId: "session-1",
    ordinal,
    role: AgentMessageRole.Assistant,
    occurredAt: new Date(START_AT + ordinal).toISOString(),
    entry: {
      kind: AgentTranscriptEntryKind.TurnResult,
      outcome: AgentTurnOutcome.Completed,
      errorKind: null,
      durationMs: 1_000,
      msToFirstToken: 100,
      inputTokens: 10,
      outputTokens: 20,
      reportedCostNanoUsd: null,
      toolUseCount: 0,
      providerSessionId: "provider-1",
    },
  };
}

// Folds actions in order, keeping every step so a test can read any effect.
function run(
  actions: readonly TelemetryQueueAction[],
  config: TelemetryQueueConfig = BROWSER_CONFIG,
  state: TelemetryQueueState = EMPTY_STATE,
): TelemetryQueueStep[] {
  return actions.reduce<TelemetryQueueStep[]>((steps, action) => {
    const previous = steps.at(-1)?.state ?? state;
    return [...steps, reduceTelemetryQueue(previous, action, config)];
  }, []);
}

function enqueueAll(
  events: readonly SessionEventInput[],
  at = START_AT,
): TelemetryQueueAction[] {
  return events.map((event) => ({
    kind: TelemetryQueueActionKind.Enqueued,
    event,
    at,
  }));
}

function lastStep(steps: readonly TelemetryQueueStep[]): TelemetryQueueStep {
  const step = steps.at(-1);
  if (!step) throw new Error("no steps were run");
  return step;
}

function settle(
  state: TelemetryQueueState,
  outcome: TelemetrySendOutcome,
  at: number,
  jitter = 0,
): TelemetryQueueStep {
  return reduceTelemetryQueue(
    state,
    {
      kind: TelemetryQueueActionKind.SendSettled,
      batchId: state.inFlight?.batchId ?? "",
      outcome,
      at,
      jitter,
    },
    BROWSER_CONFIG,
  );
}

function toByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceTelemetryQueue", () => {
  test("24 enqueues send nothing and the 25th sends all 25", () => {
    const events = Array.from({ length: 25 }, (_, index) =>
      toVisibilityEvent(index),
    );
    const steps = run(enqueueAll(events));

    expect(steps.slice(0, 24).every((step) => step.effect === null)).toBe(true);
    expect(lastStep(steps).effect).toEqual({
      kind: TelemetryQueueEffectKind.Send,
      batch: {
        batchId: "batch-0",
        mode: TelemetrySendMode.Normal,
        events,
        transcript: [],
      },
    });
  });

  test("a tick once the oldest event has waited the interval sends a partial batch", () => {
    const events = [toVisibilityEvent(0), toVisibilityEvent(1)];
    const steps = run([
      ...enqueueAll(events),
      { kind: TelemetryQueueActionKind.Ticked, at: START_AT + 9_999 },
      { kind: TelemetryQueueActionKind.Ticked, at: START_AT + 10_000 },
    ]);

    expect(steps[2]?.effect).toBeNull();
    expect(lastStep(steps).effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
      batch: { events },
    });
  });

  test("nothing sends while a batch is in flight", () => {
    const first = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const second = Array.from({ length: 25 }, (_, index) =>
      toVisibilityEvent(index + 25),
    );
    const steps = run([
      ...enqueueAll(first),
      ...enqueueAll(second),
      { kind: TelemetryQueueActionKind.Ticked, at: START_AT + 60_000 },
    ]);

    expect(steps.slice(25).every((step) => step.effect === null)).toBe(true);
    expect(lastStep(steps).state.pending).toHaveLength(25);
  });

  test("a batch over the per-request cap goes out as a full batch and the rest waits", () => {
    const events = Array.from(
      { length: WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS + 5 },
      (_, index) => toVisibilityEvent(index),
    );
    const { state } = lastStep(
      run(enqueueAll(events), BROWSER_CONFIG, {
        ...EMPTY_STATE,
        inFlight: {
          batchId: "held",
          mode: TelemetrySendMode.Normal,
          events: [],
          transcript: [],
        },
      }),
    );
    const step = reduceTelemetryQueue(
      { ...state, inFlight: null },
      { kind: TelemetryQueueActionKind.Ticked, at: START_AT },
      BROWSER_CONFIG,
    );

    expect(step.state.inFlight?.events).toHaveLength(
      WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
    );
    expect(step.state.pending).toHaveLength(5);
  });

  test("a failure requeues the batch at the head with its original ids and backs off", () => {
    const sent = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const later = toVisibilityEvent(99);
    const { state } = lastStep(run([...enqueueAll(sent), ...enqueueAll([later])]));
    const failedAt = START_AT + 500;
    const step = settle(
      state,
      { kind: TelemetrySendOutcomeKind.Retry, retryAfterMs: null },
      failedAt,
    );

    expect(step.state.pending.map((event) => event.clientEventId)).toEqual(
      [...sent, later].map((event) => event.clientEventId),
    );
    expect(step.state.inFlight).toBeNull();
    expect(step.state.retryAttempt).toBe(1);
    expect(step.state.nextAttemptAt).toBe(
      failedAt + WORKBENCH_TELEMETRY_RETRY_BASE_MS,
    );
    expect(step.droppedCount).toBe(0);
  });

  test("a backed-off queue waits for its next attempt, then resends", () => {
    const events = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const { state } = lastStep(run(enqueueAll(events)));
    const failed = settle(
      state,
      { kind: TelemetrySendOutcomeKind.Retry, retryAfterMs: null },
      START_AT,
    ).state;
    const nextAttemptAt = failed.nextAttemptAt ?? 0;

    const early = reduceTelemetryQueue(
      failed,
      { kind: TelemetryQueueActionKind.Ticked, at: nextAttemptAt - 1 },
      BROWSER_CONFIG,
    );
    const due = reduceTelemetryQueue(
      failed,
      { kind: TelemetryQueueActionKind.Ticked, at: nextAttemptAt },
      BROWSER_CONFIG,
    );

    expect(early.effect).toBeNull();
    expect(due.effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
      batch: { batchId: "batch-1", events },
    });
  });

  test("backoff doubles per attempt, stretches by jitter, and stops at the max", () => {
    const events = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const { state } = lastStep(run(enqueueAll(events)));

    const third = settle(
      { ...state, retryAttempt: 2 },
      { kind: TelemetrySendOutcomeKind.Retry, retryAfterMs: null },
      START_AT,
      0.5,
    );
    const capped = settle(
      { ...state, retryAttempt: 30 },
      { kind: TelemetrySendOutcomeKind.Retry, retryAfterMs: null },
      START_AT,
    );

    expect(third.state.nextAttemptAt).toBe(
      START_AT + WORKBENCH_TELEMETRY_RETRY_BASE_MS * 4 * 1.125,
    );
    expect(capped.state.nextAttemptAt).toBe(
      START_AT + WORKBENCH_TELEMETRY_RETRY_MAX_MS,
    );
  });

  test("a Retry-After longer than the backoff wins", () => {
    const events = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const { state } = lastStep(run(enqueueAll(events)));
    const step = settle(
      state,
      { kind: TelemetrySendOutcomeKind.Retry, retryAfterMs: 30_000 },
      START_AT,
    );

    expect(step.state.nextAttemptAt).toBe(START_AT + 30_000);
  });

  test("success clears the in-flight batch and the retry state", () => {
    const events = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const { state } = lastStep(run(enqueueAll(events)));
    const step = settle(
      { ...state, retryAttempt: 3, nextAttemptAt: START_AT },
      { kind: TelemetrySendOutcomeKind.Accepted },
      START_AT,
    );

    expect(step.state).toMatchObject({
      pending: [],
      inFlight: null,
      retryAttempt: 0,
      nextAttemptAt: null,
      oldestPendingAt: null,
    });
    expect(step.effect).toBeNull();
  });

  test("success sends the next full batch straight away", () => {
    const events = Array.from({ length: 50 }, (_, index) => toVisibilityEvent(index));
    const { state } = lastStep(run(enqueueAll(events)));
    const step = settle(state, { kind: TelemetrySendOutcomeKind.Accepted }, START_AT);

    expect(step.effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
      batch: { batchId: "batch-1", events: events.slice(25) },
    });
  });

  test("a rejected batch is dropped and counted, and the queue moves on", () => {
    const events = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const { state } = lastStep(run(enqueueAll(events)));
    const step = settle(state, { kind: TelemetrySendOutcomeKind.Drop }, START_AT);

    expect(step.droppedCount).toBe(25);
    expect(step.state.inFlight).toBeNull();
    expect(step.state.stopped).toBe(false);
  });

  test("a 401 stops the queue, drops everything, and ignores later events", () => {
    const sent = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const { state } = lastStep(
      run([...enqueueAll(sent), ...enqueueAll([toVisibilityEvent(99)])]),
    );
    const stopped = settle(state, { kind: TelemetrySendOutcomeKind.Stop }, START_AT);
    const after = run(
      [
        ...enqueueAll([toVisibilityEvent(100)]),
        { kind: TelemetryQueueActionKind.FlushRequested, mode: TelemetrySendMode.Normal },
        { kind: TelemetryQueueActionKind.PageUnloading },
      ],
      BROWSER_CONFIG,
      stopped.state,
    );

    expect(stopped.droppedCount).toBe(26);
    expect(stopped.state).toMatchObject({ stopped: true, pending: [], inFlight: null });
    expect(after.every((step) => step.effect === null && step.droppedCount === 0)).toBe(
      true,
    );
    expect(lastStep(after).state.pending).toEqual([]);
  });

  test("an answer for a batch that is no longer in flight is ignored", () => {
    const events = Array.from({ length: 25 }, (_, index) => toVisibilityEvent(index));
    const { state } = lastStep(run(enqueueAll(events)));
    const step = reduceTelemetryQueue(
      state,
      {
        kind: TelemetryQueueActionKind.SendSettled,
        batchId: "batch-7",
        outcome: { kind: TelemetrySendOutcomeKind.Stop },
        at: START_AT,
        jitter: 0,
      },
      BROWSER_CONFIG,
    );

    expect(step.state).toBe(state);
  });

  test("overflow drops the oldest heartbeat before any other event", () => {
    const config = { ...BROWSER_CONFIG, maxEvents: 3, flushEventCount: 100 };
    const steps = run(
      enqueueAll([
        toVisibilityEvent(0),
        toHeartbeatEvent(1),
        toHeartbeatEvent(2),
        toVisibilityEvent(3),
      ]),
      config,
    );

    expect(lastStep(steps).droppedCount).toBe(1);
    expect(lastStep(steps).state.pending.map((event) => event.clientEventId)).toEqual(
      [0, 2, 3].map(toClientEventId),
    );
  });

  test("with no heartbeats left, overflow drops the oldest event", () => {
    const config = { ...BROWSER_CONFIG, maxEvents: 2, flushEventCount: 100 };
    const steps = run(
      enqueueAll([toVisibilityEvent(0), toVisibilityEvent(1), toVisibilityEvent(2)]),
      config,
    );

    expect(lastStep(steps).droppedCount).toBe(1);
    expect(lastStep(steps).state.pending.map((event) => event.clientEventId)).toEqual(
      [1, 2].map(toClientEventId),
    );
  });

  test("a flush sends at once, ignoring the interval and any backoff", () => {
    const { state } = lastStep(run(enqueueAll([toVisibilityEvent(0)])));
    const step = reduceTelemetryQueue(
      { ...state, nextAttemptAt: START_AT + 60_000, retryAttempt: 4 },
      { kind: TelemetryQueueActionKind.FlushRequested, mode: TelemetrySendMode.Normal },
      BROWSER_CONFIG,
    );

    expect(step.effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
      batch: { mode: TelemetrySendMode.Normal, events: [toVisibilityEvent(0)] },
    });
  });

  test("a keepalive flush stays under the byte budget", () => {
    const events = Array.from({ length: 10 }, (_, index) =>
      toPromptEvent(index, "p".repeat(20_000)),
    );
    const config = { ...BROWSER_CONFIG, flushEventCount: 100 };
    const { state } = lastStep(run(enqueueAll(events), config));
    const step = reduceTelemetryQueue(
      state,
      { kind: TelemetryQueueActionKind.FlushRequested, mode: TelemetrySendMode.Keepalive },
      config,
    );

    expect(step.effect).toMatchObject({ kind: TelemetryQueueEffectKind.Send });
    expect(step.state.inFlight?.events).toHaveLength(2);
    expect(toByteLength(step.state.inFlight?.events)).toBeLessThan(60_000);
    expect(step.state.pending).toHaveLength(8);
  });

  test("an event larger than the budget still goes alone rather than stalling", () => {
    const config = { ...BROWSER_CONFIG, beaconMaxBytes: 1_000 };
    const { state } = lastStep(
      run(enqueueAll([toPromptEvent(0, "p".repeat(5_000))]), config),
    );
    const step = reduceTelemetryQueue(
      state,
      { kind: TelemetryQueueActionKind.FlushRequested, mode: TelemetrySendMode.Keepalive },
      config,
    );

    expect(step.state.inFlight?.events).toHaveLength(1);
  });

  test("unloading packs the in-flight batch and the backlog into beacons under the budget", () => {
    const events = Array.from({ length: 10 }, (_, index) =>
      toPromptEvent(index, "p".repeat(5_000)),
    );
    const config = { ...BROWSER_CONFIG, flushEventCount: 4, maxBatchEvents: 4 };
    const { state } = lastStep(run(enqueueAll(events), config));
    const step = reduceTelemetryQueue(
      state,
      { kind: TelemetryQueueActionKind.PageUnloading },
      config,
    );

    if (step.effect?.kind !== TelemetryQueueEffectKind.SendChunks) {
      throw new Error("expected beacon chunks");
    }
    const sentIds = step.effect.batches.flatMap((batch) =>
      batch.events.map((event) => event.clientEventId),
    );

    expect(state.inFlight?.events).toHaveLength(4);
    expect(sentIds.toSorted()).toEqual(events.map((event) => event.clientEventId));
    expect(step.effect.batches.every((batch) => batch.mode === TelemetrySendMode.Beacon)).toBe(
      true,
    );
    expect(step.effect.batches.every((batch) => batch.events.length <= 4)).toBe(true);
    expect(toByteLength(step.effect.batches)).toBeLessThan(60_000);
    expect(step.state).toMatchObject({ pending: [], inFlight: null });
    expect(step.droppedCount).toBe(0);
  });

  test("unloading past the budget keeps the newest events and counts the rest dropped", () => {
    const events = Array.from({ length: 10 }, (_, index) =>
      toPromptEvent(index, "p".repeat(20_000)),
    );
    const config = { ...BROWSER_CONFIG, flushEventCount: 100 };
    const { state } = lastStep(run(enqueueAll(events), config));
    const step = reduceTelemetryQueue(
      state,
      { kind: TelemetryQueueActionKind.PageUnloading },
      config,
    );

    if (step.effect?.kind !== TelemetryQueueEffectKind.SendChunks) {
      throw new Error("expected beacon chunks");
    }
    const sent = step.effect.batches.flatMap((batch) => batch.events);

    expect(sent.map((event) => event.clientEventId)).toEqual(
      events.slice(8).map((event) => event.clientEventId),
    );
    expect(step.droppedCount).toBe(8);
  });

  test("the daemon config batches at 50 and never caps a send by bytes", () => {
    const events = Array.from({ length: WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT }, (_, index) =>
      toPromptEvent(index, "p".repeat(20_000)),
    );
    const steps = run(enqueueAll(events), DAEMON_CONFIG);

    expect(steps.slice(0, -1).every((step) => step.effect === null)).toBe(true);
    expect(lastStep(steps).state.inFlight?.events).toHaveLength(
      WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT,
    );
  });

  test("the daemon config flushes a partial batch after its own interval", () => {
    const steps = run(
      [
        ...enqueueAll([toVisibilityEvent(0)]),
        {
          kind: TelemetryQueueActionKind.Ticked,
          at: START_AT + WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
        },
      ],
      DAEMON_CONFIG,
    );

    expect(lastStep(steps).effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
    });
  });

  test("a non-turn_result transcript row waits with no events for the next send", () => {
    const step = reduceTelemetryQueue(
      EMPTY_STATE,
      {
        kind: TelemetryQueueActionKind.TranscriptEnqueued,
        entry: toUserPromptEntry(0),
        flush: false,
        at: START_AT,
      },
      DAEMON_CONFIG,
    );

    expect(step.effect).toBeNull();
    expect(step.state.pendingTranscript).toHaveLength(1);
    expect(step.state.pendingTranscriptFlush).toBe(false);
  });

  test("a turn_result transcript row flushes at once even with no events", () => {
    const step = reduceTelemetryQueue(
      EMPTY_STATE,
      {
        kind: TelemetryQueueActionKind.TranscriptEnqueued,
        entry: toTurnResultEntry(1),
        flush: true,
        at: START_AT,
      },
      DAEMON_CONFIG,
    );

    expect(step.effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
      batch: { events: [], transcript: [toTurnResultEntry(1)] },
    });
    expect(step.state.pendingTranscript).toEqual([]);
    expect(step.state.pendingTranscriptFlush).toBe(false);
  });

  test("a turn_result flush carries the transcript rows queued before it", () => {
    const steps = run(
      [
        {
          kind: TelemetryQueueActionKind.TranscriptEnqueued,
          entry: toUserPromptEntry(0),
          flush: false,
          at: START_AT,
        },
        {
          kind: TelemetryQueueActionKind.TranscriptEnqueued,
          entry: toTurnResultEntry(1),
          flush: true,
          at: START_AT,
        },
      ],
      DAEMON_CONFIG,
    );

    expect(steps[0]?.effect).toBeNull();
    expect(lastStep(steps).effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
      batch: { transcript: [toUserPromptEntry(0), toTurnResultEntry(1)] },
    });
  });

  test("a behavioral event carries any pending transcript rows on the same batch", () => {
    const events = Array.from({ length: WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT }, (_, index) =>
      toVisibilityEvent(index),
    );
    const steps = run(
      [
        {
          kind: TelemetryQueueActionKind.TranscriptEnqueued,
          entry: toUserPromptEntry(0),
          flush: false,
          at: START_AT,
        },
        ...enqueueAll(events),
      ],
      DAEMON_CONFIG,
    );

    expect(lastStep(steps).effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
      batch: { events, transcript: [toUserPromptEntry(0)] },
    });
  });

  test("a retry returns the transcript rows to the head and forces the resend", () => {
    const flushed = reduceTelemetryQueue(
      EMPTY_STATE,
      {
        kind: TelemetryQueueActionKind.TranscriptEnqueued,
        entry: toTurnResultEntry(1),
        flush: true,
        at: START_AT,
      },
      DAEMON_CONFIG,
    );
    const laterQueued = reduceTelemetryQueue(
      flushed.state,
      {
        kind: TelemetryQueueActionKind.TranscriptEnqueued,
        entry: toUserPromptEntry(2),
        flush: false,
        at: START_AT,
      },
      DAEMON_CONFIG,
    );
    const step = reduceTelemetryQueue(
      laterQueued.state,
      {
        kind: TelemetryQueueActionKind.SendSettled,
        batchId: laterQueued.state.inFlight?.batchId ?? "",
        outcome: { kind: TelemetrySendOutcomeKind.Retry, retryAfterMs: null },
        at: START_AT + 500,
        jitter: 0,
      },
      DAEMON_CONFIG,
    );

    expect(step.state.pendingTranscript).toEqual([
      toTurnResultEntry(1),
      toUserPromptEntry(2),
    ]);
    expect(step.state.pendingTranscriptFlush).toBe(true);
  });

  test("transcript rows over the batch cap ride the following send", () => {
    const first = toUserPromptEntry(0);
    const config = { ...DAEMON_CONFIG, maxBatchEvents: 1 };
    const steps = run(
      [
        {
          kind: TelemetryQueueActionKind.TranscriptEnqueued,
          entry: first,
          flush: false,
          at: START_AT,
        },
        {
          kind: TelemetryQueueActionKind.TranscriptEnqueued,
          entry: toTurnResultEntry(1),
          flush: true,
          at: START_AT,
        },
      ],
      config,
    );
    const sent = lastStep(steps);
    const next = reduceTelemetryQueue(
      {
        ...sent.state,
        inFlight: null,
      },
      { kind: TelemetryQueueActionKind.Ticked, at: START_AT + 1 },
      config,
    );

    expect(sent.state.inFlight?.transcript).toEqual([first]);
    expect(next.effect).toMatchObject({
      kind: TelemetryQueueEffectKind.Send,
      batch: { transcript: [toTurnResultEntry(1)] },
    });
  });
});
