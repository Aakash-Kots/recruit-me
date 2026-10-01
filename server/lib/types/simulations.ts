import type {
  SimulationCallCloseCode,
  SimulationCallEndReason,
} from "@/lib/enums/simulations";
import type { SimulationCallTokenClaims } from "@/lib/schemas";
import type {
  CompiledVoiceCallPersona,
  SimulationTranscriptTurn,
  SimulationVoiceUsage,
} from "@/lib/types/simulations";
import type {
  TurnAssemblerEffectKind,
  TurnAssemblerInputKind,
  VoiceSessionEventKind,
} from "../enums/simulations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One tool call the provider relayed, before its arguments are validated. */
export type VoiceSessionToolCall = {
  name: string;
  args: unknown;
};

/** One event a voice session raises, in the order the provider delivered it. */
export type VoiceSessionEvent =
  | { kind: VoiceSessionEventKind.Audio; pcm: Uint8Array<ArrayBuffer> }
  | { kind: VoiceSessionEventKind.CandidateTranscript; text: string }
  | { kind: VoiceSessionEventKind.PersonaTranscript; text: string }
  | { kind: VoiceSessionEventKind.Interrupted }
  | { kind: VoiceSessionEventKind.TurnComplete }
  | { kind: VoiceSessionEventKind.ToolCall; calls: VoiceSessionToolCall[] }
  | { kind: VoiceSessionEventKind.Usage; usage: SimulationVoiceUsage }
  /** False when the session started fresh and needs the transcript re-seeded. */
  | { kind: VoiceSessionEventKind.Reconnected; resumed: boolean }
  | { kind: VoiceSessionEventKind.Closed };

/** What a voice session needs to open: who the persona is, and where to resume from. */
export type VoiceSessionConnectInput = {
  persona: CompiledVoiceCallPersona;
  modelId: string;
  /** The provider's own voice name. */
  voice: string;
  /** Null starts a fresh session. */
  resumptionHandle: string | null;
  onEvent: (event: VoiceSessionEvent) => void;
};

/** A stage direction for the persona, and whether it should answer at once. */
export type VoiceSessionNote = {
  note: string;
  respond: boolean;
};

// An interface because it is a class contract: the hub only talks to this, so a
// fake drives it in tests and a second provider slots in without the hub changing.
/** One live speech-to-speech session with a voice model. */
export interface VoiceSessionProvider {
  /** Open the session; true when it resumed from the handle given. */
  connect(input: VoiceSessionConnectInput): Promise<boolean>;
  sendAudio(pcm: Uint8Array): void;
  injectNote(input: VoiceSessionNote): void;
  /** Replay earlier turns into a session that could not resume. */
  seedHistory(turns: readonly SimulationTranscriptTurn[]): void;
  /** The latest handle a later session can resume from, or null when none is resumable. */
  resumptionHandle(): string | null;
  close(): void;
}

/** One input the turn assembler folds, stamped with milliseconds from the call's start. */
export type TurnAssemblerInput =
  | { kind: TurnAssemblerInputKind.CandidateText; text: string; atMs: number }
  | {
      kind: TurnAssemblerInputKind.PersonaAudio;
      audioMs: number;
      atMs: number;
    }
  | { kind: TurnAssemblerInputKind.PersonaText; text: string; atMs: number }
  | { kind: TurnAssemblerInputKind.Interrupted; atMs: number }
  | { kind: TurnAssemblerInputKind.TurnComplete; atMs: number }
  | {
      kind: TurnAssemblerInputKind.PlaybackMark;
      itemId: string;
      playedMs: number;
    }
  | { kind: TurnAssemblerInputKind.Flush; atMs: number };

/** One effect of folding an input: a turn to write, or a persona turn boundary to signal. */
export type TurnAssemblerEffect =
  | { kind: TurnAssemblerEffectKind.TurnClosed; turn: SimulationTranscriptTurn }
  | { kind: TurnAssemblerEffectKind.PersonaTurnStarted; itemId: string }
  | { kind: TurnAssemblerEffectKind.PersonaTurnEnded; itemId: string }
  | { kind: TurnAssemblerEffectKind.PersonaInterrupted; itemId: string };

/** A candidate turn still being spoken. */
export type OpenCandidateTurn = {
  text: string;
  startedMs: number;
  lastMs: number;
};

/** A persona turn still being spoken, with how much audio it has produced. */
export type OpenPersonaTurn = OpenCandidateTurn & {
  itemId: string;
  audioMs: number;
  interrupted: boolean;
  /** How much the browser played before the cut, once it says; null until then. */
  playedMs: number | null;
};

/** An interrupted persona turn waiting for the browser to say how much of it played. */
export type AwaitingMarkPersonaTurn = {
  itemId: string;
  turn: SimulationTranscriptTurn;
  audioMs: number;
};

/** The turns open on a call, and the counters that name the next ones. */
export type TurnAssemblerState = {
  nextOrdinal: number;
  nextPersonaItem: number;
  candidate: OpenCandidateTurn | null;
  persona: OpenPersonaTurn | null;
  awaitingMark: AwaitingMarkPersonaTurn | null;
};

/** The assembler's state after one input, and what the hub must do about it. */
export type TurnAssemblerStep = {
  state: TurnAssemblerState;
  effects: TurnAssemblerEffect[];
};

/** The outcome of authenticating a call socket upgrade. */
export type SimulationCallUpgradeAuthResult =
  | { ok: true; claims: SimulationCallTokenClaims }
  | { ok: false; code: SimulationCallCloseCode };

/** What working out a call's hard stop reads. */
export type PlanSimulationCallClockInput = {
  /** When the persona first spoke. */
  startedAt: Date;
  maxCallMinutes: number;
  /** The assessment's deadline, or null for a Test call. */
  dueAt: Date | null;
};

/** When a call must stop, why, and when the persona is told to wrap up. */
export type SimulationCallClock = {
  callCapEndsAt: Date;
  /** The limit that binds first: the call's own cap, or the assessment's deadline. */
  capReason: SimulationCallEndReason;
  wrapUpAt: Date;
};

/** What deciding whether to nudge the persona about a silent candidate reads. */
export type SimulationSilenceNudgeInput = {
  nowMs: number;
  /** When the candidate last said anything, or the persona last finished a line. */
  lastActivityMs: number;
  /** When the persona was last nudged, or null if never. */
  lastNudgeMs: number | null;
  isPersonaSpeaking: boolean;
};
