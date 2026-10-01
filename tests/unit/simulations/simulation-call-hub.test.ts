import { addMinutes } from "date-fns";
import type { WSContext } from "hono/ws";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS } from "@/lib/constants/simulations";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import { LlmCallStage } from "@/lib/enums/ai";
import {
  AssessmentCollectionReason,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  SimulationCallClientFrameKind,
  SimulationCallCloseCode,
  SimulationCallEndReason,
  SimulationCallOutcome,
  SimulationCallServerFrameKind,
  SimulationConversationEventKind,
  SimulationConversationPurpose,
  SimulationConversationStatus,
  SimulationPersonaTool,
} from "@/lib/enums/simulations";
import type { SimulationCallServerFrame } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import type { simulationConversation } from "@/server/db/schema";
import {
  SIMULATION_CALL_CAP_OVERRUN_MS,
  SIMULATION_CALL_NOTE_LINE_DROPPED,
  SIMULATION_CALL_NOTE_SPEAK_FIRST,
  SIMULATION_CALL_NOTE_WRAP_UP,
  SIMULATION_PERSONA_AUDIO_BYTES_PER_SECOND,
} from "../../../server/lib/constants/simulations";
import { VoiceSessionEventKind } from "../../../server/lib/enums/simulations";
import type {
  VoiceSessionConnectInput,
  VoiceSessionEvent,
  VoiceSessionProvider,
} from "../../../server/lib/types/simulations";
import {
  attachSimulationCall,
  detachSimulationCall,
  receiveSimulationCallFrame,
} from "../../../server/services/simulations/simulation-call-hub";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";

const {
  FakeVoiceSessionProvider,
  providerRef,
  databaseRef,
  collectAssessmentMock,
  recordLlmUsageMock,
} = vi.hoisted(() => {
  const providerRef: { current: FakeVoiceSessionProvider | null } = {
    current: null,
  };

  // The hub only talks to the provider interface, so this stands in for Gemini
  // Live and hands the test the event callback the hub registered on connect.
  /** A voice session the test drives by emitting provider events itself. */
  class FakeVoiceSessionProvider implements VoiceSessionProvider {
    #onEvent: ((event: VoiceSessionEvent) => void) | null = null;
    readonly connect = vi.fn(
      async (input: VoiceSessionConnectInput): Promise<boolean> => {
        this.#onEvent = input.onEvent;
        return false;
      },
    );
    readonly sendAudio = vi.fn();
    readonly injectNote = vi.fn();
    readonly seedHistory = vi.fn();
    readonly resumptionHandle = vi.fn((): string | null => null);
    readonly close = vi.fn();

    constructor() {
      providerRef.current = this;
    }

    emit(event: VoiceSessionEvent): void {
      this.#onEvent?.(event);
    }
  }

  return {
    FakeVoiceSessionProvider,
    providerRef,
    databaseRef: { current: null as DbOrTransaction | null },
    collectAssessmentMock: vi.fn(),
    recordLlmUsageMock: vi.fn(),
  };
});

vi.mock("@/server/db/client", () => ({
  db: new Proxy(
    {},
    {
      get: (_target, property) => {
        if (databaseRef.current === null) {
          throw new Error("No fake database is installed for this test");
        }
        return Reflect.get(databaseRef.current, property);
      },
    },
  ),
}));
vi.mock("../../../server/services/simulations/gemini-live-provider", () => ({
  GeminiLiveProvider: FakeVoiceSessionProvider,
}));
vi.mock("@/server/services/simulations/compile-voice-call-persona", () => ({
  compileVoiceCallPersonaPrompt: () => ({
    systemInstruction: "persona",
    tools: [],
  }),
}));
vi.mock("@/server/services/assessments/collect-assessment", () => ({
  collectAssessment: collectAssessmentMock,
}));
vi.mock("@/server/observability/record-llm-usage", () => ({
  recordLlmUsage: recordLlmUsageMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConversationRow = typeof simulationConversation.$inferSelect;

type FakeProvider = InstanceType<typeof FakeVoiceSessionProvider>;

type FakeSocket = {
  socket: WSContext;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};

type StartCallInput = {
  purpose: SimulationConversationPurpose;
  /** The attempt's deadline; null leaves the call's own cap binding. */
  dueAt?: Date | null;
};

type CallHarness = {
  conversationId: string;
  assessmentId: string | null;
  client: FakeSocket;
  provider: FakeProvider;
  queries: () => RecordedQuery[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-10-01T09:00:00.000Z");
const MAX_CALL_MINUTES = 10;
const ONE_SECOND_OF_AUDIO = new Uint8Array(
  SIMULATION_PERSONA_AUDIO_BYTES_PER_SECOND,
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The hub keeps one module-level session per conversation, so every call in the
// file gets its own id and no test inherits another's live session.
let conversationCounter = 0;

/** Drain every pending microtask, which the hub's awaited db chains resolve through. */
async function flush(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

/** Advance the fake clock and let whatever the timers kicked off settle. */
async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}

function createSocket(): FakeSocket {
  const send = vi.fn();
  const close = vi.fn();
  return {
    socket: { send, close, readyState: 1 } as unknown as WSContext,
    send,
    close,
  };
}

/** Every JSON control frame the hub sent a socket, in order; audio is skipped. */
function framesOf(client: FakeSocket): SimulationCallServerFrame[] {
  return client.send.mock.calls
    .map(([data]) => data)
    .filter((data): data is string => typeof data === "string")
    .map((data) => JSON.parse(data) as SimulationCallServerFrame);
}

function framesOfKind(
  client: FakeSocket,
  kind: SimulationCallServerFrameKind,
): SimulationCallServerFrame[] {
  return framesOf(client).filter((frame) => frame.kind === kind);
}

/** The guarded updates that moved the conversation row to ended. */
function endingUpdates(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter(
    (query) =>
      query.operation === RecordedOperation.Update &&
      query.set?.status === SimulationConversationStatus.Ended,
  );
}

/** The kinds of the conversation events the hub appended, in order. */
function eventKinds(queries: RecordedQuery[]): unknown[] {
  return queries
    .filter(
      (query) =>
        query.operation === RecordedOperation.Insert &&
        query.table === "simulation_conversation_event",
    )
    .flatMap((query) => query.values.map((value) => value.kind));
}

function buildConversationRow(
  purpose: SimulationConversationPurpose,
): ConversationRow {
  const [template] = SIMULATION_SCENARIO_TEMPLATES;
  if (!template) throw new Error("No simulation templates are defined");
  conversationCounter += 1;
  const id = `conv_${conversationCounter}`;
  return {
    id,
    organizationId: "org_acme",
    assessmentId:
      purpose === SimulationConversationPurpose.Assessment ? `asm_${id}` : null,
    roleAssessmentId: "ra_support",
    exerciseId: template.exercise.id,
    purpose,
    modality: "voice",
    status: SimulationConversationStatus.Pending,
    endReason: null,
    startedAt: null,
    endedAt: null,
    lastConnectedAt: null,
    provider: "gemini_live",
    modelId: "gemini-live-test",
    voice: "Puck",
    promptVersion: 1,
    scenarioSnapshot: {
      ...template.exercise,
      maxCallMinutes: MAX_CALL_MINUTES,
    },
    providerResumptionHandle: null,
    audioOutput: null,
    costNanoUsd: 0,
    createdByUserId: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

// The first select on the conversation table is the context load, which joins in
// the org name and the attempt; every later one (row poll, lost race) reads the
// row alone. The ending update is guarded on `status <> ended`, so it lands once.
/** Open a socket on a fresh conversation and let the hub put the call live. */
async function startCall({
  purpose,
  dueAt = null,
}: StartCallInput): Promise<CallHarness> {
  let stored = buildConversationRow(purpose);
  let isContextLoaded = false;
  const recording = createRecordingDatabase((query) => {
    if (
      query.operation === RecordedOperation.Select &&
      query.table === "simulation_conversation"
    ) {
      if (isContextLoaded) return [stored];
      isContextLoaded = true;
      return [
        {
          conversation: stored,
          organizationName: "Acme Telecom",
          dueAt,
          assessmentStatus:
            purpose === SimulationConversationPurpose.Assessment
              ? AssessmentStatus.InProgress
              : null,
        },
      ];
    }
    if (
      query.operation === RecordedOperation.Update &&
      query.table === "simulation_conversation" &&
      typeof query.set?.status === "string"
    ) {
      if (stored.status === SimulationConversationStatus.Ended) return [];
      stored = { ...stored, ...query.set } as ConversationRow;
      return [stored];
    }
    return [];
  });
  databaseRef.current = recording.database;

  const client = createSocket();
  attachSimulationCall({ conversationId: stored.id, socket: client.socket });
  await flush();
  const provider = providerRef.current;
  if (provider === null) throw new Error("The hub never opened a provider");
  return {
    conversationId: stored.id,
    assessmentId: stored.assessmentId,
    client,
    provider,
    queries: recording.queries,
  };
}

function personaCallsEndCall(provider: FakeProvider): void {
  provider.emit({
    kind: VoiceSessionEventKind.ToolCall,
    calls: [
      {
        name: SimulationPersonaTool.EndCall,
        args: { outcome: SimulationCallOutcome.Resolved },
      },
    ],
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("simulation call hub", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "Date",
      ],
    });
    vi.setSystemTime(NOW);
    providerRef.current = null;
    databaseRef.current = null;
    collectAssessmentMock.mockReset();
    collectAssessmentMock.mockResolvedValue(undefined);
    recordLlmUsageMock.mockReset();
    recordLlmUsageMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("an assessment call the persona ends with end_call collects the attempt once its goodbye finishes", async () => {
    const call = await startCall({
      purpose: SimulationConversationPurpose.Assessment,
    });
    expect(
      framesOfKind(call.client, SimulationCallServerFrameKind.Ready),
    ).toHaveLength(1);
    expect(call.provider.injectNote).toHaveBeenCalledWith({
      note: SIMULATION_CALL_NOTE_SPEAK_FIRST,
      respond: true,
    });

    await advance(90_000);
    call.provider.emit({
      kind: VoiceSessionEventKind.Audio,
      pcm: ONE_SECOND_OF_AUDIO,
    });
    call.provider.emit({
      kind: VoiceSessionEventKind.Usage,
      usage: {
        textInputTokens: 100,
        audioInputTokens: 200,
        textOutputTokens: 30,
        audioOutputTokens: 400,
      },
    });
    personaCallsEndCall(call.provider);
    await flush();

    // The goodbye is still playing, so nothing has ended yet.
    expect(endingUpdates(call.queries())).toEqual([]);
    expect(collectAssessmentMock).not.toHaveBeenCalled();

    call.provider.emit({ kind: VoiceSessionEventKind.TurnComplete });
    await flush();

    expect(endingUpdates(call.queries())).toHaveLength(1);
    expect(endingUpdates(call.queries())[0]?.set?.endReason).toBe(
      SimulationCallEndReason.CallerHungUp,
    );
    expect(collectAssessmentMock).toHaveBeenCalledExactlyOnceWith({
      assessmentId: call.assessmentId,
      reason: AssessmentCollectionReason.Submitted,
    });
    expect(
      framesOfKind(call.client, SimulationCallServerFrameKind.Ended),
    ).toEqual([
      {
        kind: SimulationCallServerFrameKind.Ended,
        reason: SimulationCallEndReason.CallerHungUp,
        durationSeconds: 90,
      },
    ]);
    expect(call.client.close).toHaveBeenCalledWith(
      SimulationCallCloseCode.Normal,
      "call over",
    );
    expect(call.provider.close).toHaveBeenCalled();
    expect(recordLlmUsageMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        stage: LlmCallStage.SimulationCall,
        promptTokens: 300,
        completionTokens: 430,
      }),
    );
  });

  test("a hang-up after end_call keeps the persona's reason, and later triggers never end or collect again", async () => {
    const call = await startCall({
      purpose: SimulationConversationPurpose.Assessment,
    });
    call.provider.emit({
      kind: VoiceSessionEventKind.Audio,
      pcm: ONE_SECOND_OF_AUDIO,
    });
    personaCallsEndCall(call.provider);

    receiveSimulationCallFrame({
      conversationId: call.conversationId,
      socket: call.client.socket,
      frame: { kind: SimulationCallClientFrameKind.HangUp },
    });
    await flush();

    // The goodbye overrun, the call cap and a late turn completion all come after.
    call.provider.emit({ kind: VoiceSessionEventKind.TurnComplete });
    await advance(SIMULATION_CALL_CAP_OVERRUN_MS);
    await advance(MAX_CALL_MINUTES * 60_000);

    const endings = endingUpdates(call.queries());
    expect(endings).toHaveLength(1);
    expect(endings[0]?.set?.endReason).toBe(
      SimulationCallEndReason.CallerHungUp,
    );
    expect(collectAssessmentMock).toHaveBeenCalledOnce();
    expect(
      framesOfKind(call.client, SimulationCallServerFrameKind.Ended),
    ).toHaveLength(1);
  });

  test("the attempt's deadline ends the call as time expired after the wrap-up note, and a late end_call changes nothing", async () => {
    const dueAt = addMinutes(NOW, 3);
    const call = await startCall({
      purpose: SimulationConversationPurpose.Assessment,
      dueAt,
    });

    await advance(2 * 60_000);
    expect(call.provider.injectNote).toHaveBeenCalledWith({
      note: SIMULATION_CALL_NOTE_WRAP_UP,
      respond: false,
    });
    expect(endingUpdates(call.queries())).toEqual([]);

    await advance(60_000);
    personaCallsEndCall(call.provider);
    await advance(SIMULATION_CALL_CAP_OVERRUN_MS);

    const endings = endingUpdates(call.queries());
    expect(endings).toHaveLength(1);
    expect(endings[0]?.set?.endReason).toBe(
      SimulationCallEndReason.TimeExpired,
    );
    expect(collectAssessmentMock).toHaveBeenCalledExactlyOnceWith({
      assessmentId: call.assessmentId,
      reason: AssessmentCollectionReason.TimeExpired,
    });
  });

  test("a Test call that the persona ends never collects anything", async () => {
    const call = await startCall({
      purpose: SimulationConversationPurpose.Preview,
    });

    // No persona turn is open, so end_call ends the call at once.
    personaCallsEndCall(call.provider);
    await flush();

    expect(endingUpdates(call.queries())).toHaveLength(1);
    expect(collectAssessmentMock).not.toHaveBeenCalled();
    expect(
      framesOfKind(call.client, SimulationCallServerFrameKind.Debug),
    ).toHaveLength(1);
    expect(
      framesOfKind(call.client, SimulationCallServerFrameKind.Ended),
    ).toEqual([
      expect.objectContaining({ reason: SimulationCallEndReason.CallerHungUp }),
    ]);
  });

  test("a second socket takes the call over and the first socket's frames and close are ignored", async () => {
    const call = await startCall({
      purpose: SimulationConversationPurpose.Assessment,
    });
    const second = createSocket();

    attachSimulationCall({
      conversationId: call.conversationId,
      socket: second.socket,
    });
    await flush();

    expect(
      framesOfKind(call.client, SimulationCallServerFrameKind.Superseded),
    ).toHaveLength(1);
    expect(call.client.close).toHaveBeenCalledWith(
      SimulationCallCloseCode.Superseded,
      "superseded",
    );
    expect(framesOfKind(second, SimulationCallServerFrameKind.Ready)).toEqual([
      expect.objectContaining({ resumed: true }),
    ]);
    expect(call.provider.injectNote).toHaveBeenLastCalledWith({
      note: SIMULATION_CALL_NOTE_LINE_DROPPED,
      respond: true,
    });

    // The superseded socket's hang-up and close no longer reach the call.
    receiveSimulationCallFrame({
      conversationId: call.conversationId,
      socket: call.client.socket,
      frame: { kind: SimulationCallClientFrameKind.HangUp },
    });
    detachSimulationCall({
      conversationId: call.conversationId,
      socket: call.client.socket,
    });
    await flush();
    expect(endingUpdates(call.queries())).toEqual([]);
    expect(eventKinds(call.queries())).not.toContain(
      SimulationConversationEventKind.ConnectionDropped,
    );

    receiveSimulationCallFrame({
      conversationId: call.conversationId,
      socket: second.socket,
      frame: { kind: SimulationCallClientFrameKind.HangUp },
    });
    await flush();
    expect(endingUpdates(call.queries())[0]?.set?.endReason).toBe(
      SimulationCallEndReason.CandidateHungUp,
    );
    expect(
      framesOfKind(second, SimulationCallServerFrameKind.Ended),
    ).toHaveLength(1);
  });

  test("a Test call whose socket drops ends at once as connection lost, without collecting", async () => {
    const call = await startCall({
      purpose: SimulationConversationPurpose.Preview,
    });

    detachSimulationCall({
      conversationId: call.conversationId,
      socket: call.client.socket,
    });
    await flush();

    const endings = endingUpdates(call.queries());
    expect(endings).toHaveLength(1);
    expect(endings[0]?.set?.endReason).toBe(
      SimulationCallEndReason.ConnectionLost,
    );
    expect(eventKinds(call.queries())).toContain(
      SimulationConversationEventKind.ConnectionDropped,
    );
    expect(call.provider.close).toHaveBeenCalled();
    expect(collectAssessmentMock).not.toHaveBeenCalled();
  });

  test("an assessment call whose socket drops is held for the grace window, then let go without ending", async () => {
    const call = await startCall({
      purpose: SimulationConversationPurpose.Assessment,
    });

    detachSimulationCall({
      conversationId: call.conversationId,
      socket: call.client.socket,
    });
    await advance(SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS - 1);
    expect(call.provider.close).not.toHaveBeenCalled();

    await advance(1);
    expect(call.provider.close).toHaveBeenCalled();
    expect(endingUpdates(call.queries())).toEqual([]);
    expect(collectAssessmentMock).not.toHaveBeenCalled();
  });
});
