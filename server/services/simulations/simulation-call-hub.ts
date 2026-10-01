import { and, desc, eq, max, ne, sql } from "drizzle-orm";
import type { WSContext } from "hono/ws";
import {
  SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS,
  SIMULATION_PREVIEW_MAX_CALL_MINUTES,
} from "@/lib/constants/simulations";
import { LlmCallStage, LlmProvider } from "@/lib/enums/ai";
import {
  AssessmentCollectionReason,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  SimulationCallClientFrameKind,
  SimulationCallCloseCode,
  SimulationCallEndReason,
  SimulationCallErrorCode,
  type SimulationCallOutcome,
  SimulationCallPhase,
  SimulationCallServerFrameKind,
  SimulationConversationEventKind,
  SimulationConversationPurpose,
  SimulationConversationStatus,
  SimulationPersonaTool,
  SimulationSpeaker,
} from "@/lib/enums/simulations";
import {
  type SimulationCallClientFrame,
  type SimulationCallServerFrame,
  type SimulationConversationEvent,
  simulationPersonaToolCallSchema,
} from "@/lib/schemas";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import {
  toSimulationCallEndReason,
  toSimulationSpeaker,
} from "@/lib/helpers/simulations/to-simulation-conversation-enums";
import type {
  SimulationTranscriptTurn,
  SimulationVoiceUsage,
} from "@/lib/types/simulations";
import { db } from "@/server/db/client";
import {
  assessment,
  organization,
  simulationConversation,
  simulationConversationEvent,
  simulationConversationTurn,
} from "@/server/db/schema";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";
import { collectAssessment } from "@/server/services/assessments/collect-assessment";
import { compileVoiceCallPersonaPrompt } from "@/server/services/simulations/compile-voice-call-persona";
import {
  SIMULATION_CALL_CAP_OVERRUN_MS,
  SIMULATION_CALL_NOTE_GONE_QUIET,
  SIMULATION_CALL_NOTE_LINE_DROPPED,
  SIMULATION_CALL_NOTE_SPEAK_FIRST,
  SIMULATION_CALL_NOTE_WRAP_UP,
  SIMULATION_CALL_RESEED_TURNS,
  SIMULATION_CALL_ROW_POLL_MS,
  SIMULATION_CALL_SILENCE_CHECK_MS,
  SIMULATION_PERSONA_AUDIO_BYTES_PER_SECOND,
} from "../../lib/constants/simulations";
import {
  TurnAssemblerEffectKind,
  TurnAssemblerInputKind,
  VoiceSessionEventKind,
} from "../../lib/enums/simulations";
import {
  createTurnAssemblerState,
  foldTurnInput,
} from "../../lib/helpers/simulations/assemble-simulation-turns";
import { priceSimulationVoiceUsage } from "../../lib/helpers/simulations/price-simulation-voice-usage";
import {
  isSimulationSilenceNudgeDue,
  planSimulationCallClock,
} from "../../lib/helpers/simulations/simulation-call-clock";
import type {
  SimulationCallClock,
  TurnAssemblerInput,
  TurnAssemblerState,
  VoiceSessionEvent,
  VoiceSessionProvider,
  VoiceSessionToolCall,
} from "../../lib/types/simulations";
import { GeminiLiveProvider } from "./gemini-live-provider";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CallContext = {
  conversation: typeof simulationConversation.$inferSelect;
  organizationName: string;
  /** The attempt's deadline and status; null for a Test call. */
  dueAt: Date | null;
  assessmentStatus: AssessmentStatus | null;
};

type GoLiveInput = {
  context: CallContext;
  /** Whether the voice session picked up from the stored handle. */
  resumed: boolean;
};

type PendingEnd = {
  reason: SimulationCallEndReason;
  outcome: SimulationCallOutcome | null;
};

type AttachSimulationCallInput = {
  conversationId: string;
  socket: WSContext;
};

type ReceiveSimulationCallFrameInput = AttachSimulationCallInput & {
  frame: SimulationCallClientFrame;
};

type ReceiveSimulationCallAudioInput = AttachSimulationCallInput & {
  pcm: Uint8Array;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_USAGE: SimulationVoiceUsage = {
  textInputTokens: 0,
  audioInputTokens: 0,
  textOutputTokens: 0,
  audioOutputTokens: 0,
};

// One process carries every live call, like the copilot, so the hub is a module singleton.
const sessions = new Map<string, SimulationCallSession>();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Load a conversation with what its persona and clock need, or null when it is gone. */
async function loadCallContext(
  conversationId: string,
): Promise<CallContext | null> {
  const [found] = await db
    .select({
      conversation: simulationConversation,
      organizationName: organization.name,
      dueAt: assessment.dueAt,
      assessmentStatus: assessment.status,
    })
    .from(simulationConversation)
    .innerJoin(
      organization,
      eq(organization.id, simulationConversation.organizationId),
    )
    .leftJoin(
      assessment,
      eq(assessment.id, simulationConversation.assessmentId),
    )
    .where(eq(simulationConversation.id, conversationId))
    .limit(1);
  if (found === undefined) return null;
  return {
    ...found,
    assessmentStatus:
      found.assessmentStatus === null
        ? null
        : toAssessmentStatus(found.assessmentStatus),
  };
}

/** The conversation's most recent turns, oldest first, for re-seeding a fresh session. */
async function loadRecentTurns(
  conversationId: string,
): Promise<SimulationTranscriptTurn[]> {
  const rows = await db
    .select({
      ordinal: simulationConversationTurn.ordinal,
      speaker: simulationConversationTurn.speaker,
      text: simulationConversationTurn.text,
      heardText: simulationConversationTurn.heardText,
      startedMs: simulationConversationTurn.startedMs,
      endedMs: simulationConversationTurn.endedMs,
      interrupted: simulationConversationTurn.interrupted,
    })
    .from(simulationConversationTurn)
    .where(eq(simulationConversationTurn.conversationId, conversationId))
    .orderBy(desc(simulationConversationTurn.ordinal))
    .limit(SIMULATION_CALL_RESEED_TURNS);
  return rows.toReversed().map((row) => ({
    ...row,
    speaker: toSimulationSpeaker(row.speaker),
  }));
}

/** The ordinal the conversation's next turn is written under. */
async function loadNextOrdinal(conversationId: string): Promise<number> {
  const [found] = await db
    .select({ last: max(simulationConversationTurn.ordinal) })
    .from(simulationConversationTurn)
    .where(eq(simulationConversationTurn.conversationId, conversationId));
  return found?.last === null || found?.last === undefined ? 0 : found.last + 1;
}

/** Add one session's token counts onto another's. */
function addUsage(
  total: SimulationVoiceUsage,
  more: SimulationVoiceUsage,
): SimulationVoiceUsage {
  return {
    textInputTokens: total.textInputTokens + more.textInputTokens,
    audioInputTokens: total.audioInputTokens + more.audioInputTokens,
    textOutputTokens: total.textOutputTokens + more.textOutputTokens,
    audioOutputTokens: total.audioOutputTokens + more.audioOutputTokens,
  };
}

/** Whole seconds between two instants, never negative. */
function secondsBetween(from: Date | null, to: Date | null): number {
  if (from === null || to === null) return 0;
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 1000));
}

// /////////////////////////////////////////////
/* Session */
// /////////////////////////////////////////////

// Mutable by design: one object owns a live call's socket, provider session,
// timers and open turns, and every path out of the call goes through #release.
/** One live simulation call: the candidate's socket bridged to a voice session. */
class SimulationCallSession {
  readonly #conversationId: string;
  #socket: WSContext | null;
  #context: CallContext | null = null;
  #provider: VoiceSessionProvider | null = null;
  #startedAt: Date | null = null;
  #clock: SimulationCallClock | null = null;
  #turns: TurnAssemblerState = createTurnAssemblerState();
  #usage: SimulationVoiceUsage = EMPTY_USAGE;
  #isMuted = false;
  #isEnding = false;
  #isReleased = false;
  #pendingEnd: PendingEnd | null = null;
  #lastActivityMs = 0;
  #lastNudgeMs: number | null = null;
  #droppedAt: Date | null = null;
  #isOpeningOwed = false;
  #timers: ReturnType<typeof setTimeout>[] = [];
  #graceTimer: ReturnType<typeof setTimeout> | null = null;
  #writes: Promise<void> = Promise.resolve();

  constructor(conversationId: string, socket: WSContext) {
    this.#conversationId = conversationId;
    this.#socket = socket;
  }

  /** Take over the call from a new socket, superseding any socket already on it. */
  attach(socket: WSContext): void {
    const previous = this.#socket;
    this.#socket = socket;
    if (previous !== null && previous !== socket) {
      this.#sendTo(previous, {
        kind: SimulationCallServerFrameKind.Superseded,
      });
      previous.close(SimulationCallCloseCode.Superseded, "superseded");
    }
    if (this.#graceTimer !== null) {
      clearTimeout(this.#graceTimer);
      this.#graceTimer = null;
    }
    if (
      this.#isEnding ||
      this.#provider === null ||
      this.#clock === null ||
      this.#startedAt === null
    ) {
      return;
    }
    if (this.#droppedAt !== null) {
      this.#recordEvent({
        kind: SimulationConversationEventKind.ConnectionResumed,
        payload: { gapMs: Date.now() - this.#droppedAt.getTime() },
      });
      this.#droppedAt = null;
    }
    this.#sendReady(true);
    this.#injectNote(
      this.#isOpeningOwed
        ? SIMULATION_CALL_NOTE_SPEAK_FIRST
        : SIMULATION_CALL_NOTE_LINE_DROPPED,
      true,
    );
    this.#isOpeningOwed = false;
  }

  /** Let go of a socket that closed, holding the voice session for the grace window. */
  detach(socket: WSContext): void {
    if (this.#socket !== socket) return;
    this.#socket = null;
    // A call still starting checks for its socket once it is live.
    if (this.#isEnding || this.#isReleased || this.#startedAt === null) return;
    this.#recordEvent({
      kind: SimulationConversationEventKind.ConnectionDropped,
      payload: {},
    });
    this.#holdForGrace();
  }

  /** Act on one control frame from the candidate's socket. */
  receiveFrame(socket: WSContext, frame: SimulationCallClientFrame): void {
    if (socket !== this.#socket) return;
    switch (frame.kind) {
      case SimulationCallClientFrameKind.HangUp:
        void this.#finish(
          this.#pendingEnd ?? {
            reason: SimulationCallEndReason.CandidateHungUp,
            outcome: null,
          },
        );
        return;
      case SimulationCallClientFrameKind.Mute:
        this.#isMuted = frame.muted;
        return;
      case SimulationCallClientFrameKind.PlaybackMark:
        this.#fold({
          kind: TurnAssemblerInputKind.PlaybackMark,
          itemId: frame.itemId,
          playedMs: frame.playedMs,
        });
        return;
      case SimulationCallClientFrameKind.CaptionsToggled:
        this.#recordEvent({
          kind: SimulationConversationEventKind.CaptionsToggled,
          payload: { on: frame.on },
        });
        return;
    }
  }

  /** Pass the candidate's microphone audio to the persona, unless muted. */
  receiveAudio(socket: WSContext, pcm: Uint8Array): void {
    if (socket !== this.#socket || this.#isMuted || this.#isEnding) return;
    if (this.#startedAt === null) return;
    this.#provider?.sendAudio(pcm);
  }

  // Ready is sent before the speak-first note, so the browser is listening by the
  // time the persona's first audio lands.
  /** Load the call, open the persona's voice session and put the call live. */
  async start(): Promise<void> {
    try {
      const context = await loadCallContext(this.#conversationId);
      if (context === null) {
        this.#refuse(SimulationCallErrorCode.CallEnded);
        return;
      }
      this.#context = context;
      const { conversation } = context;
      if (conversation.status === SimulationConversationStatus.Ended) {
        this.#sendEndedFrom(conversation);
        await this.#release();
        return;
      }
      const isAttemptOver =
        conversation.purpose === SimulationConversationPurpose.Assessment &&
        context.assessmentStatus !== AssessmentStatus.InProgress;
      if (isAttemptOver) {
        this.#refuse(SimulationCallErrorCode.CallEnded);
        return;
      }

      const provider = new GeminiLiveProvider();
      const resumed = await provider.connect({
        persona: compileVoiceCallPersonaPrompt({
          exercise: conversation.scenarioSnapshot,
          organizationName: context.organizationName,
        }),
        modelId: conversation.modelId,
        voice: conversation.voice,
        resumptionHandle: conversation.providerResumptionHandle,
        onEvent: (event) => this.#onProviderEvent(event),
      });
      if (this.#isReleased) {
        provider.close();
        return;
      }
      this.#provider = provider;
      await this.#goLive({ context, resumed });
    } catch (error: unknown) {
      console.error("[simulation-call] could not start the call", error);
      this.#refuse(SimulationCallErrorCode.ProviderUnavailable);
    }
  }

  /** Mark the row live, set the clock and timers, and open the conversation. */
  async #goLive({ context, resumed }: GoLiveInput): Promise<void> {
    const { conversation } = context;
    const now = new Date();
    const isFirstConnect = conversation.startedAt === null;
    const startedAt = conversation.startedAt ?? now;
    await db
      .update(simulationConversation)
      .set({
        status: SimulationConversationStatus.Live,
        startedAt,
        lastConnectedAt: now,
      })
      .where(
        and(
          eq(simulationConversation.id, conversation.id),
          ne(simulationConversation.status, SimulationConversationStatus.Ended),
        ),
      );
    const nextOrdinal = await loadNextOrdinal(conversation.id);
    // A hang-up or a dropped voice session mid-start has already let the call go.
    if (this.#isEnding || this.#isReleased) return;
    this.#startedAt = startedAt;
    this.#turns = { ...createTurnAssemblerState(), nextOrdinal };
    this.#lastActivityMs = this.#elapsedMs();

    const exercise = conversation.scenarioSnapshot;
    this.#clock = planSimulationCallClock({
      startedAt,
      maxCallMinutes:
        conversation.purpose === SimulationConversationPurpose.Preview
          ? Math.min(
              exercise.maxCallMinutes,
              SIMULATION_PREVIEW_MAX_CALL_MINUTES,
            )
          : exercise.maxCallMinutes,
      dueAt: context.dueAt,
    });
    this.#recordEvent({
      kind: SimulationConversationEventKind.Connected,
      payload: { resumed },
    });
    if (!isFirstConnect && !resumed) {
      const recentTurns = await loadRecentTurns(conversation.id);
      if (this.#isEnding || this.#isReleased) return;
      this.#provider?.seedHistory(recentTurns);
    }
    this.#scheduleTimers(this.#clock, now);
    if (this.#isEnding) return;
    // A socket that closed mid-start had nothing to detach from yet.
    if (this.#socket === null) {
      this.#isOpeningOwed = isFirstConnect;
      this.#holdForGrace();
      return;
    }

    this.#sendReady(!isFirstConnect);
    this.#injectNote(
      isFirstConnect
        ? SIMULATION_CALL_NOTE_SPEAK_FIRST
        : SIMULATION_CALL_NOTE_LINE_DROPPED,
      true,
    );
  }

  /** Keep the voice session open for a returning socket, then let it go; a Test call just ends. */
  #holdForGrace(): void {
    if (this.#graceTimer !== null || this.#isReleased) return;
    // A Test call mints a new conversation on every dial, so nothing comes back to resume it.
    if (
      this.#context?.conversation.purpose ===
      SimulationConversationPurpose.Preview
    ) {
      void this.#finish({
        reason: SimulationCallEndReason.ConnectionLost,
        outcome: null,
      });
      return;
    }
    this.#droppedAt = new Date();
    this.#graceTimer = setTimeout(() => {
      void this.#release();
    }, SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS);
  }

  /** Arm the cap, wrap-up, row poll and silence timers against the call's clock. */
  #scheduleTimers(clock: SimulationCallClock, now: Date): void {
    const capInMs = clock.callCapEndsAt.getTime() - now.getTime();
    if (capInMs <= 0) {
      void this.#finish({ reason: clock.capReason, outcome: null });
      return;
    }
    const wrapUpInMs = clock.wrapUpAt.getTime() - now.getTime();
    this.#timers = [
      ...this.#timers,
      setTimeout(() => {
        void this.#finish({ reason: clock.capReason, outcome: null });
      }, capInMs),
      ...(wrapUpInMs > 0
        ? [
            setTimeout(() => {
              this.#injectNote(SIMULATION_CALL_NOTE_WRAP_UP, false);
              this.#recordEvent({
                kind: SimulationConversationEventKind.WrapUpSent,
                payload: {},
              });
            }, wrapUpInMs),
          ]
        : []),
      setInterval(() => {
        void this.#pollRow();
      }, SIMULATION_CALL_ROW_POLL_MS),
      setInterval(() => this.#checkSilence(), SIMULATION_CALL_SILENCE_CHECK_MS),
    ];
  }

  /** Stop the call when something else ended its row: a collection or a cancel. */
  async #pollRow(): Promise<void> {
    if (this.#isEnding) return;
    try {
      const [row] = await db
        .select()
        .from(simulationConversation)
        .where(eq(simulationConversation.id, this.#conversationId))
        .limit(1);
      if (
        row?.status !== SimulationConversationStatus.Ended ||
        this.#isEnding
      ) {
        return;
      }
      this.#isEnding = true;
      this.#fold({
        kind: TurnAssemblerInputKind.Flush,
        atMs: this.#elapsedMs(),
      });
      this.#sendEndedFrom(row);
      await this.#release();
    } catch (error: unknown) {
      console.warn("[simulation-call] row poll failed", error);
    }
  }

  /** Nudge the persona when the candidate has gone quiet for too long. */
  #checkSilence(): void {
    if (this.#isEnding || this.#socket === null) return;
    const nowMs = this.#elapsedMs();
    const isDue = isSimulationSilenceNudgeDue({
      nowMs,
      lastActivityMs: this.#lastActivityMs,
      lastNudgeMs: this.#lastNudgeMs,
      isPersonaSpeaking: this.#turns.persona !== null,
    });
    if (!isDue) return;
    this.#lastNudgeMs = nowMs;
    this.#injectNote(SIMULATION_CALL_NOTE_GONE_QUIET, true);
  }

  /** React to one event from the persona's voice session. */
  #onProviderEvent(event: VoiceSessionEvent): void {
    if (this.#isReleased) return;
    const atMs = this.#elapsedMs();
    switch (event.kind) {
      // Folded first, so a new turn's start frame reaches the browser before its
      // audio and the browser can tag every chunk with the turn it belongs to.
      case VoiceSessionEventKind.Audio:
        this.#fold({
          kind: TurnAssemblerInputKind.PersonaAudio,
          audioMs:
            (event.pcm.byteLength / SIMULATION_PERSONA_AUDIO_BYTES_PER_SECOND) *
            1000,
          atMs,
        });
        if (this.#socket !== null) this.#socket.send(event.pcm);
        return;
      case VoiceSessionEventKind.CandidateTranscript:
        this.#lastActivityMs = atMs;
        this.#fold({
          kind: TurnAssemblerInputKind.CandidateText,
          text: event.text,
          atMs,
        });
        return;
      case VoiceSessionEventKind.PersonaTranscript:
        this.#fold({
          kind: TurnAssemblerInputKind.PersonaText,
          text: event.text,
          atMs,
        });
        return;
      case VoiceSessionEventKind.Interrupted:
        this.#fold({ kind: TurnAssemblerInputKind.Interrupted, atMs });
        return;
      case VoiceSessionEventKind.TurnComplete:
        this.#lastActivityMs = atMs;
        this.#fold({ kind: TurnAssemblerInputKind.TurnComplete, atMs });
        if (this.#pendingEnd !== null) void this.#finish(this.#pendingEnd);
        return;
      case VoiceSessionEventKind.ToolCall:
        for (const call of event.calls) this.#onToolCall(call, atMs);
        return;
      case VoiceSessionEventKind.Usage:
        this.#usage = addUsage(this.#usage, event.usage);
        return;
      case VoiceSessionEventKind.Reconnected:
        this.#recordEvent({
          kind: SimulationConversationEventKind.ProviderReconnected,
          payload: { resumed: event.resumed },
        });
        if (!event.resumed) void this.#reseed();
        return;
      case VoiceSessionEventKind.Closed:
        // The row stays live: the browser redials and the next session resumes.
        this.#send({
          kind: SimulationCallServerFrameKind.Error,
          code: SimulationCallErrorCode.ProviderUnavailable,
          retryable: true,
        });
        void this.#release();
        return;
    }
  }

  /** Replay the transcript so far into a voice session that could not resume. */
  async #reseed(): Promise<void> {
    await this.#writes;
    this.#provider?.seedHistory(await loadRecentTurns(this.#conversationId));
  }

  /** Record one persona tool call, and act on a hang-up. */
  #onToolCall(call: VoiceSessionToolCall, atMs: number): void {
    const parsed = simulationPersonaToolCallSchema.safeParse({
      tool: call.name,
      args: call.args,
    });
    if (!parsed.success) {
      console.warn(
        "[simulation-call] dropped a malformed tool call",
        call.name,
      );
      return;
    }
    const toolCall = parsed.data;
    this.#recordEvent({
      kind: SimulationConversationEventKind.ToolCalled,
      payload: { toolCall },
    });
    if (
      this.#context?.conversation.purpose ===
      SimulationConversationPurpose.Preview
    ) {
      this.#send({ kind: SimulationCallServerFrameKind.Debug, toolCall, atMs });
    }
    switch (toolCall.tool) {
      case SimulationPersonaTool.SetMood:
        this.#recordEvent({
          kind: SimulationConversationEventKind.MoodChanged,
          payload: toolCall.args,
        });
        return;
      case SimulationPersonaTool.EndCall:
        this.#requestEnd({
          reason: SimulationCallEndReason.CallerHungUp,
          outcome: toolCall.args.outcome,
        });
        return;
    }
  }

  // The goodbye is usually still being spoken when end_call lands, so the call
  // ends on that turn's completion, bounded so a stuck turn cannot hold it open.
  /** End once the persona's goodbye has finished, or at once if it already has. */
  #requestEnd(pendingEnd: PendingEnd): void {
    if (this.#isEnding || this.#pendingEnd !== null) return;
    if (this.#turns.persona === null) {
      void this.#finish(pendingEnd);
      return;
    }
    this.#pendingEnd = pendingEnd;
    this.#timers = [
      ...this.#timers,
      setTimeout(() => {
        void this.#finish(pendingEnd);
      }, SIMULATION_CALL_CAP_OVERRUN_MS),
    ];
  }

  // The row is ended before the attempt is collected so the browser's refresh on
  // `ended` already lands on the receipt.
  /** End the call for good: flush, close the row, collect the attempt, tell the browser. */
  async #finish({ reason, outcome }: PendingEnd): Promise<void> {
    if (this.#isEnding) return;
    this.#isEnding = true;
    this.#clearTimers();
    this.#send({
      kind: SimulationCallServerFrameKind.State,
      phase: SimulationCallPhase.Ending,
    });
    this.#fold({ kind: TurnAssemblerInputKind.Flush, atMs: this.#elapsedMs() });

    try {
      const endedAt = new Date();
      const [ended] = await db
        .update(simulationConversation)
        .set({
          status: SimulationConversationStatus.Ended,
          endReason: reason,
          endedAt,
          providerResumptionHandle: null,
        })
        .where(
          and(
            eq(simulationConversation.id, this.#conversationId),
            ne(
              simulationConversation.status,
              SimulationConversationStatus.Ended,
            ),
          ),
        )
        .returning();
      if (ended === undefined) {
        const [row] = await db
          .select()
          .from(simulationConversation)
          .where(eq(simulationConversation.id, this.#conversationId))
          .limit(1);
        if (row !== undefined) this.#sendEndedFrom(row);
        return;
      }

      this.#recordEvent({
        kind: SimulationConversationEventKind.Ended,
        payload: { reason, outcome },
      });
      this.#provider?.close();
      this.#provider = null;
      if (
        ended.purpose === SimulationConversationPurpose.Assessment &&
        ended.assessmentId !== null
      ) {
        await this.#collect(ended.assessmentId, reason);
      }
      this.#sendEndedFrom(ended);
    } catch (error: unknown) {
      console.error("[simulation-call] could not end the call", error);
      this.#send({
        kind: SimulationCallServerFrameKind.Error,
        code: SimulationCallErrorCode.Internal,
        retryable: false,
      });
    } finally {
      await this.#release();
    }
  }

  // The panel's Finish button settles a lost collection, so a failure here is
  // logged rather than surfaced.
  /** Submit the attempt the call belonged to. */
  async #collect(
    assessmentId: string,
    reason: SimulationCallEndReason,
  ): Promise<void> {
    try {
      await collectAssessment({
        assessmentId,
        reason:
          reason === SimulationCallEndReason.TimeExpired
            ? AssessmentCollectionReason.TimeExpired
            : AssessmentCollectionReason.Submitted,
      });
    } catch (error: unknown) {
      console.warn("[simulation-call] collecting the attempt failed", error);
    }
  }

  // Every way out of a call ends here, live or ended: the row keeps its latest
  // handle and cost so a returning candidate resumes on the same conversation.
  /** Close the voice session, persist the handle and cost, and drop the session. */
  async #release(): Promise<void> {
    if (this.#isReleased) return;
    this.#isReleased = true;
    this.#clearTimers();
    if (this.#graceTimer !== null) clearTimeout(this.#graceTimer);
    if (!this.#isEnding) {
      this.#fold({
        kind: TurnAssemblerInputKind.Flush,
        atMs: this.#elapsedMs(),
      });
    }
    const handle = this.#provider?.resumptionHandle() ?? null;
    this.#provider?.close();
    this.#provider = null;
    if (sessions.get(this.#conversationId) === this) {
      sessions.delete(this.#conversationId);
    }
    this.#socket?.close(SimulationCallCloseCode.Normal, "call over");
    this.#socket = null;

    const usage = this.#usage;
    const costNanoUsd = priceSimulationVoiceUsage(usage);
    try {
      await this.#writes;
      await db
        .update(simulationConversation)
        .set({
          ...(this.#isEnding ? {} : { providerResumptionHandle: handle }),
          costNanoUsd: sql`${simulationConversation.costNanoUsd} + ${costNanoUsd}`,
        })
        .where(eq(simulationConversation.id, this.#conversationId));
    } catch (error: unknown) {
      console.error("[simulation-call] could not persist the session", error);
    }
    if (this.#context === null || costNanoUsd === 0) return;
    await recordLlmUsage({
      stage: LlmCallStage.SimulationCall,
      modelId: this.#context.conversation.modelId,
      providerSlug: LlmProvider.Gemini,
      promptTokens: usage.textInputTokens + usage.audioInputTokens,
      completionTokens: usage.textOutputTokens + usage.audioOutputTokens,
      cachedPromptTokens: null,
      cacheWriteTokens: null,
      costNanoUsd,
    });
  }

  /** Fold one input into the open turns, writing closed turns and signalling the browser. */
  #fold(input: TurnAssemblerInput): void {
    const step = foldTurnInput(this.#turns, input);
    this.#turns = step.state;
    for (const effect of step.effects) {
      switch (effect.kind) {
        case TurnAssemblerEffectKind.TurnClosed:
          this.#writeTurn(effect.turn);
          break;
        case TurnAssemblerEffectKind.PersonaTurnStarted:
          this.#send({
            kind: SimulationCallServerFrameKind.PersonaTurnStarted,
            itemId: effect.itemId,
          });
          break;
        case TurnAssemblerEffectKind.PersonaTurnEnded:
          this.#send({
            kind: SimulationCallServerFrameKind.PersonaTurnEnded,
            itemId: effect.itemId,
          });
          break;
        case TurnAssemblerEffectKind.PersonaInterrupted:
          this.#send({
            kind: SimulationCallServerFrameKind.Interrupted,
            itemId: effect.itemId,
          });
          break;
      }
    }
    this.#sendCaptions(input);
  }

  // A candidate's own words are captioned only on a Test call; a candidate sees
  // the caller's lines alone, as a phone with captions would show them.
  /** Send the caption line the input just grew. */
  #sendCaptions(input: TurnAssemblerInput): void {
    if (
      input.kind === TurnAssemblerInputKind.PersonaText &&
      this.#turns.persona !== null
    ) {
      this.#send({
        kind: SimulationCallServerFrameKind.Caption,
        id: this.#turns.persona.itemId,
        speaker: SimulationSpeaker.Persona,
        text: this.#turns.persona.text.trim(),
        atMs: Math.round(this.#turns.persona.startedMs),
      });
      return;
    }
    const isPreview =
      this.#context?.conversation.purpose ===
      SimulationConversationPurpose.Preview;
    if (
      isPreview &&
      input.kind === TurnAssemblerInputKind.CandidateText &&
      this.#turns.candidate !== null
    ) {
      this.#send({
        kind: SimulationCallServerFrameKind.Caption,
        id: `candidate-${Math.round(this.#turns.candidate.startedMs)}`,
        speaker: SimulationSpeaker.Candidate,
        text: this.#turns.candidate.text.trim(),
        atMs: Math.round(this.#turns.candidate.startedMs),
      });
    }
  }

  /** Tell the persona something it must not say aloud, and log that it was told. */
  #injectNote(note: string, respond: boolean): void {
    this.#provider?.injectNote({ note, respond });
    this.#recordEvent({
      kind: SimulationConversationEventKind.NoteInjected,
      payload: { note },
    });
  }

  /** Queue a write so turns and events land in the order they happened. */
  #queueWrite(write: () => Promise<unknown>): void {
    this.#writes = this.#writes.then(write).then(
      () => undefined,
      (error: unknown) => {
        console.error("[simulation-call] write failed", error);
      },
    );
  }

  /** Append one closed turn to the transcript. */
  #writeTurn(turn: SimulationTranscriptTurn): void {
    const conversationId = this.#conversationId;
    this.#queueWrite(() =>
      db
        .insert(simulationConversationTurn)
        .values({
          conversationId,
          ordinal: turn.ordinal,
          speaker: turn.speaker,
          text: turn.text,
          heardText: turn.heardText,
          startedMs: Math.round(turn.startedMs),
          endedMs: Math.round(turn.endedMs),
          interrupted: turn.interrupted,
        })
        .onConflictDoNothing(),
    );
  }

  /** Append one non-turn event to the call's log. */
  #recordEvent(event: SimulationConversationEvent): void {
    const conversationId = this.#conversationId;
    const atMs = Math.round(this.#elapsedMs());
    this.#queueWrite(() =>
      db
        .insert(simulationConversationEvent)
        .values({ conversationId, atMs, ...event }),
    );
  }

  /** Milliseconds since the call went live; zero before it did. */
  #elapsedMs(): number {
    return this.#startedAt === null
      ? 0
      : Math.max(0, Date.now() - this.#startedAt.getTime());
  }

  /** Tell the browser the call is up, with the clock it runs against. */
  #sendReady(resumed: boolean): void {
    if (this.#startedAt === null || this.#clock === null) return;
    this.#send({
      kind: SimulationCallServerFrameKind.Ready,
      startedAt: this.#startedAt.getTime(),
      callCapEndsAt: this.#clock.callCapEndsAt.getTime(),
      resumed,
    });
  }

  /** Tell the browser how a call ended, from its stored row. */
  #sendEndedFrom(row: typeof simulationConversation.$inferSelect): void {
    this.#send({
      kind: SimulationCallServerFrameKind.Ended,
      reason: toSimulationCallEndReason(row.endReason),
      durationSeconds: secondsBetween(row.startedAt, row.endedAt),
    });
  }

  /** Tell the browser why the call cannot be carried, then drop the session. */
  #refuse(code: SimulationCallErrorCode): void {
    this.#send({
      kind: SimulationCallServerFrameKind.Error,
      code,
      retryable: code === SimulationCallErrorCode.ProviderUnavailable,
    });
    void this.#release();
  }

  #send(frame: SimulationCallServerFrame): void {
    if (this.#socket !== null) this.#sendTo(this.#socket, frame);
  }

  #sendTo(socket: WSContext, frame: SimulationCallServerFrame): void {
    try {
      socket.send(JSON.stringify(frame));
    } catch (error: unknown) {
      console.warn("[simulation-call] could not send a frame", error);
    }
  }

  #clearTimers(): void {
    for (const timer of this.#timers) clearTimeout(timer);
    this.#timers = [];
  }
}

// /////////////////////////////////////////////
/* Hub */
// /////////////////////////////////////////////

// A second socket for the same conversation (another tab, a reconnect) takes the
// call over; the first is told it was superseded and closed.
/** Bridge a newly opened socket into its conversation's live call, starting it if needed. */
export function attachSimulationCall({
  conversationId,
  socket,
}: AttachSimulationCallInput): void {
  const existing = sessions.get(conversationId);
  if (existing !== undefined) {
    existing.attach(socket);
    return;
  }
  const session = new SimulationCallSession(conversationId, socket);
  sessions.set(conversationId, session);
  void session.start();
}

/** Route one control frame from a socket to its live call. */
export function receiveSimulationCallFrame({
  conversationId,
  socket,
  frame,
}: ReceiveSimulationCallFrameInput): void {
  sessions.get(conversationId)?.receiveFrame(socket, frame);
}

/** Route one chunk of microphone audio from a socket to its live call. */
export function receiveSimulationCallAudio({
  conversationId,
  socket,
  pcm,
}: ReceiveSimulationCallAudioInput): void {
  sessions.get(conversationId)?.receiveAudio(socket, pcm);
}

/** Tell a live call its socket closed. */
export function detachSimulationCall({
  conversationId,
  socket,
}: AttachSimulationCallInput): void {
  sessions.get(conversationId)?.detach(socket);
}
