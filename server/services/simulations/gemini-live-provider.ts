import {
  type LiveServerMessage,
  MediaModality,
  Modality,
  type ModalityTokenCount,
  type Session,
  type UsageMetadata,
} from "@google/genai";
import { SIMULATION_CONNECT_TIMEOUT_MS } from "@/lib/constants/simulations";
import { SimulationSpeaker } from "@/lib/enums/simulations";
import { SimulationProviderUnavailableError } from "@/lib/errors/simulations";
import type {
  SimulationTranscriptTurn,
  SimulationVoiceUsage,
} from "@/lib/types/simulations";
import { gemini } from "@/server/ai/gemini";
import {
  SIMULATION_CALL_NOTE_PREFIX,
  SIMULATION_CALL_PROVIDER_RECONNECT_GRACE_MS,
} from "../../lib/constants/simulations";
import { VoiceSessionEventKind } from "../../lib/enums/simulations";
import type {
  VoiceSessionConnectInput,
  VoiceSessionNote,
  VoiceSessionProvider,
} from "../../lib/types/simulations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenLiveSessionInput = {
  handle: string | null;
  timeoutMs: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const AUDIO_INPUT_MIME_TYPE = "audio/pcm;rate=16000";
const TOOL_CALL_ACK = { result: "ok" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Sum the tokens of one modality out of a usage breakdown. */
function tokensOf(
  details: readonly ModalityTokenCount[] | undefined,
  modality: MediaModality,
): number {
  return (details ?? [])
    .filter((detail) => detail.modality === modality)
    .reduce((total, detail) => total + (detail.tokenCount ?? 0), 0);
}

// Anything not audio bills at the text rate: the system prompt, call notes and
// the transcript reseed are text, and an unlabelled count is treated as text.
/** Map Gemini's usage breakdown onto the voice model's billing split. */
function toVoiceUsage(usage: UsageMetadata): SimulationVoiceUsage {
  const audioInputTokens = tokensOf(
    usage.promptTokensDetails,
    MediaModality.AUDIO,
  );
  const audioOutputTokens = tokensOf(
    usage.responseTokensDetails,
    MediaModality.AUDIO,
  );
  return {
    audioInputTokens,
    textInputTokens: Math.max(
      0,
      (usage.promptTokenCount ?? 0) - audioInputTokens,
    ),
    audioOutputTokens,
    textOutputTokens: Math.max(
      0,
      (usage.responseTokenCount ?? 0) - audioOutputTokens,
    ),
  };
}

/** Decode a base64 audio chunk into bytes the socket can send as-is. */
function decodeAudio(base64: string): Uint8Array<ArrayBuffer> {
  const decoded = Buffer.from(base64, "base64");
  const bytes = new Uint8Array(decoded.byteLength);
  bytes.set(decoded);
  return bytes;
}

// /////////////////////////////////////////////
/* Provider */
// /////////////////////////////////////////////

// Gemini Live closes a session with a goAway every few minutes and drops it on any
// network fault, so the class owns resumption: the hub only sees Reconnected or Closed.
/** A simulation call's voice session on the Gemini Live API. */
export class GeminiLiveProvider implements VoiceSessionProvider {
  #input: VoiceSessionConnectInput | null = null;
  #session: Session | null = null;
  #handle: string | null = null;
  #isClosed = false;
  #isReconnecting = false;
  readonly #retiredSessions = new WeakSet<Session>();

  async connect(input: VoiceSessionConnectInput): Promise<boolean> {
    this.#input = input;
    this.#handle = input.resumptionHandle;
    if (input.resumptionHandle !== null) {
      try {
        this.#session = await this.#open({
          handle: input.resumptionHandle,
          timeoutMs: SIMULATION_CONNECT_TIMEOUT_MS,
        });
        return true;
      } catch (error: unknown) {
        console.warn("[simulation-call] resume refused, starting fresh", error);
        this.#handle = null;
      }
    }
    this.#session = await this.#open({
      handle: null,
      timeoutMs: SIMULATION_CONNECT_TIMEOUT_MS,
    });
    return false;
  }

  sendAudio(pcm: Uint8Array): void {
    this.#session?.sendRealtimeInput({
      audio: {
        data: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString(
          "base64",
        ),
        mimeType: AUDIO_INPUT_MIME_TYPE,
      },
    });
  }

  injectNote({ note, respond }: VoiceSessionNote): void {
    this.#session?.sendClientContent({
      turns: [
        {
          role: "user",
          parts: [{ text: `${SIMULATION_CALL_NOTE_PREFIX} ${note}` }],
        },
      ],
      turnComplete: respond,
    });
  }

  // Replays what each side actually heard, so a cut-off line is reseeded short.
  seedHistory(turns: readonly SimulationTranscriptTurn[]): void {
    if (turns.length === 0) return;
    this.#session?.sendClientContent({
      turns: turns.map((turn) => ({
        role: turn.speaker === SimulationSpeaker.Candidate ? "user" : "model",
        parts: [{ text: turn.heardText ?? turn.text }],
      })),
      turnComplete: false,
    });
  }

  resumptionHandle(): string | null {
    return this.#handle;
  }

  close(): void {
    this.#isClosed = true;
    this.#retire(this.#session);
    this.#session = null;
  }

  /** Close a session without treating its close as a dropped line. */
  #retire(session: Session | null): void {
    if (session === null) return;
    this.#retiredSessions.add(session);
    session.close();
  }

  // Resolves on setupComplete rather than on the socket opening: a bad key, model
  // or handle opens the socket and then closes it, which only setup tells apart.
  /** Open one Live session, resolving once the model has accepted its setup. */
  async #open({ handle, timeoutMs }: OpenLiveSessionInput): Promise<Session> {
    const input = this.#input;
    if (gemini === null || input === null) {
      throw new SimulationProviderUnavailableError();
    }

    let session: Session | null = null;
    let settleSetup: (error: Error | null) => void = () => undefined;
    const setup = new Promise<void>((resolve, reject) => {
      settleSetup = (error) => (error === null ? resolve() : reject(error));
    });
    setup.catch(() => undefined);
    const timer = setTimeout(
      () => settleSetup(new SimulationProviderUnavailableError()),
      timeoutMs,
    );

    try {
      session = await gemini.live.connect({
        model: input.modelId,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: input.persona.systemInstruction,
          tools: [{ functionDeclarations: input.persona.tools }],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: input.voice } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          enableAffectiveDialog: false,
          contextWindowCompression: { slidingWindow: {} },
          sessionResumption: handle === null ? {} : { handle },
        },
        callbacks: {
          onmessage: (message) => {
            if (message.setupComplete !== undefined) settleSetup(null);
            if (session !== null && this.#retiredSessions.has(session)) return;
            this.#handleMessage(message);
          },
          onerror: (event) => {
            console.warn("[simulation-call] live session error", event.message);
          },
          onclose: () => {
            settleSetup(new SimulationProviderUnavailableError());
            if (session !== null && !this.#retiredSessions.has(session)) {
              void this.#recover(session);
            }
          },
        },
      });
      await setup;
      return session;
    } catch (error: unknown) {
      this.#retire(session);
      throw error instanceof SimulationProviderUnavailableError
        ? error
        : new SimulationProviderUnavailableError();
    } finally {
      clearTimeout(timer);
    }
  }

  /** Turn one Live message into the voice session events the hub listens for. */
  #handleMessage(message: LiveServerMessage): void {
    const emit = this.#input?.onEvent;
    if (emit === undefined) return;
    const content = message.serverContent;

    if (message.sessionResumptionUpdate?.resumable) {
      this.#handle = message.sessionResumptionUpdate.newHandle ?? this.#handle;
    }
    if (message.goAway !== undefined) {
      void this.#swap();
    }

    for (const part of content?.modelTurn?.parts ?? []) {
      if (part.inlineData?.data !== undefined) {
        emit({
          kind: VoiceSessionEventKind.Audio,
          pcm: decodeAudio(part.inlineData.data),
        });
      }
    }
    if (content?.inputTranscription?.text) {
      emit({
        kind: VoiceSessionEventKind.CandidateTranscript,
        text: content.inputTranscription.text,
      });
    }
    if (content?.outputTranscription?.text) {
      emit({
        kind: VoiceSessionEventKind.PersonaTranscript,
        text: content.outputTranscription.text,
      });
    }
    if (content?.interrupted) emit({ kind: VoiceSessionEventKind.Interrupted });
    if (content?.turnComplete)
      emit({ kind: VoiceSessionEventKind.TurnComplete });

    const calls = message.toolCall?.functionCalls ?? [];
    if (calls.length > 0) {
      // The persona says nothing until its calls are answered, so ack at once. A
      // SILENT scheduling here would stop the model generating: dead air.
      this.#session?.sendToolResponse({
        functionResponses: calls.map((call) => ({
          id: call.id,
          name: call.name,
          response: TOOL_CALL_ACK,
        })),
      });
      emit({
        kind: VoiceSessionEventKind.ToolCall,
        calls: calls.map((call) => ({
          name: call.name ?? "",
          args: call.args,
        })),
      });
    }

    if (message.usageMetadata !== undefined) {
      emit({
        kind: VoiceSessionEventKind.Usage,
        usage: toVoiceUsage(message.usageMetadata),
      });
    }
  }

  // The old session keeps carrying audio until the new one is ready, so a goAway
  // costs the candidate nothing audible.
  /** Move to a fresh session on the latest handle ahead of a goAway. */
  async #swap(): Promise<void> {
    if (this.#isReconnecting || this.#isClosed) return;
    this.#isReconnecting = true;
    const previous = this.#session;
    try {
      const next = await this.#open({
        handle: this.#handle,
        timeoutMs: SIMULATION_CONNECT_TIMEOUT_MS,
      });
      if (this.#isClosed) {
        this.#retire(next);
        return;
      }
      this.#session = next;
      this.#retire(previous);
      this.#input?.onEvent({
        kind: VoiceSessionEventKind.Reconnected,
        resumed: this.#handle !== null,
      });
    } catch (error: unknown) {
      console.warn("[simulation-call] goAway swap failed", error);
    } finally {
      this.#isReconnecting = false;
    }
  }

  /** Bring an unexpectedly closed session back once, or report the line dead. */
  async #recover(dropped: Session): Promise<void> {
    if (this.#isClosed || dropped !== this.#session || this.#isReconnecting) {
      return;
    }
    this.#isReconnecting = true;
    this.#retiredSessions.add(dropped);
    this.#session = null;
    const handle = this.#handle;
    try {
      this.#session = await this.#open({
        handle,
        timeoutMs: SIMULATION_CALL_PROVIDER_RECONNECT_GRACE_MS,
      });
      if (this.#isClosed) {
        this.#retire(this.#session);
        return;
      }
      this.#input?.onEvent({
        kind: VoiceSessionEventKind.Reconnected,
        resumed: handle !== null,
      });
    } catch (error: unknown) {
      console.warn("[simulation-call] live session lost", error);
      if (!this.#isClosed)
        this.#input?.onEvent({ kind: VoiceSessionEventKind.Closed });
    } finally {
      this.#isReconnecting = false;
    }
  }
}
