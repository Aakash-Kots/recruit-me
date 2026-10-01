import type { FunctionDeclaration } from "@google/genai";
import type {
  SimulationCallEndReason,
  SimulationCallFailureCode,
  SimulationCallRecordingConsentVersion,
  SimulationCallStatus,
  SimulationConversationPurpose,
  SimulationDisclosureVersion,
  SimulationPersonaVoice,
  SimulationPlaybackMessageKind,
  SimulationReadinessCheck,
  SimulationScenarioTemplateKey,
  SimulationSpeaker,
} from "@/lib/enums/simulations";
import type {
  SimulationCandidateBrief,
  SimulationExercise,
  SimulationHiddenFact,
  SimulationPersonaToolCall,
  VoiceCallExercise,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One voice a caller can speak in, as the editor's picker and the speaker check offer it. */
export type SimulationPersonaVoiceOption = {
  voice: SimulationPersonaVoice;
  label: string;
  description: string;
  /** A short pre-rendered line in this voice, served from `public/`. */
  sampleUrl: string;
};

/** The sample player a voice picker and the speaker check share. */
export type VoiceSamplePlayer = {
  /** The sample playing now; null when none is. */
  playingUrl: string | null;
  /** Plays a sample, or stops it when it is the one playing. */
  toggle: (sampleUrl: string) => void;
};

/** A complete starter scenario, filled in for a fictional company. */
export type SimulationScenarioTemplate = {
  key: SimulationScenarioTemplateKey;
  label: string;
  /** What the call tests, in one line for the picker card. */
  summary: string;
  exercise: VoiceCallExercise;
};

// Persona, hidden facts, resolution and must-dos are left out on purpose: this
// is everything the candidate's browser ever receives about an exercise.
/** What a candidate sees of one simulation exercise. */
export type CandidateSimulationExercise = {
  id: string;
  title: string;
  maxCallMinutes: number;
  candidateBrief: SimulationCandidateBrief;
  /** Shown as caller ID when the phone rings. */
  callerName: string;
  /** Not a secret: the speaker check plays this voice's sample. */
  callerVoice: SimulationPersonaVoice;
};

/** One version of what a simulation candidate is told about the call. */
export type SimulationDisclosure = {
  version: SimulationDisclosureVersion;
  seen: readonly string[];
  notSeen: readonly string[];
  howItWorks: readonly string[];
};

/** One version of what a simulation candidate agrees to about the call recording. */
export type SimulationCallRecordingConsent = {
  version: SimulationCallRecordingConsentVersion;
  points: readonly string[];
};

/** An exercise and the role assessment's time limit, which checking it for gaps or readiness reads. */
export type SimulationExerciseTimingInput = {
  exercise: SimulationExercise;
  /** The role assessment's time limit, which the call must leave reading time inside. */
  timeLimitMinutes: number;
};

/** One checklist item for a voice call scenario. */
export type SimulationReadinessItem = {
  check: SimulationReadinessCheck;
  label: string;
  isMet: boolean;
};

/** What asserting a simulation's exercises can be issued reads. */
export type AssertSimulationExercisesIssuableInput = {
  exercises: readonly SimulationExercise[];
  timeLimitMinutes: number;
};

/** One spoken line, as captions show it. */
export type SimulationCaptionLine = {
  id: string;
  /** Always the caller on a candidate's call; a Test call captions both sides. */
  speaker: SimulationSpeaker;
  text: string;
  /** Milliseconds since the call connected. */
  atMs: number;
};

/** A call no one has answered yet. */
export type SimulationCallIdleState = {
  status: SimulationCallStatus.Idle;
};

/** A call that was answered and is reaching the caller. */
export type SimulationCallConnectingState = {
  status: SimulationCallStatus.Connecting;
};

/** A call the candidate and the caller are on. */
export type SimulationCallLiveState = {
  status: SimulationCallStatus.Live;
  connectedAt: Date;
  isMuted: boolean;
  /** Whether the caller is speaking right now, for the speaking indicator. */
  isCallerSpeaking: boolean;
  captions: readonly SimulationCaptionLine[];
  /** The candidate's own microphone, for their level meter; null when it isn't readable. */
  microphone: MediaStream | null;
};

/** A call whose connection dropped and is being brought back. */
export type SimulationCallReconnectingState = {
  status: SimulationCallStatus.Reconnecting;
  connectedAt: Date;
  captions: readonly SimulationCaptionLine[];
};

/** A call that is over. */
export type SimulationCallEndedState = {
  status: SimulationCallStatus.Ended;
  reason: SimulationCallEndReason;
  durationSeconds: number;
};

/** A call that could not connect, or dropped for good. */
export type SimulationCallFailedState = {
  status: SimulationCallStatus.Failed;
  code: SimulationCallFailureCode;
  /** Whether Try again can reconnect, or the call is lost. */
  canRetry: boolean;
};

/** A call taken over by the same attempt in another tab. */
export type SimulationCallSupersededState = {
  status: SimulationCallStatus.Superseded;
};

/** Where a simulation call stands, as the call panel renders it. */
export type SimulationCallState =
  | SimulationCallIdleState
  | SimulationCallConnectingState
  | SimulationCallLiveState
  | SimulationCallReconnectingState
  | SimulationCallEndedState
  | SimulationCallFailedState
  | SimulationCallSupersededState;

// The panel only ever talks to this, so the scripted demo and the real call
// runtime swap in without the panel changing.
/** What drives one simulation call: its state, and what the candidate can do to it. */
export type SimulationCallController = {
  state: SimulationCallState;
  answer: () => void;
  hangUp: () => void;
  toggleMute: () => void;
  retry: () => void;
  /** Takes the call back from another tab. */
  rejoin: () => void;
  /** Tells the call the candidate turned captions on or off, for the review. */
  reportCaptions: (isOn: boolean) => void;
};

/** Which call the call runtime dials: a candidate's exercise, or a recruiter's Test call. */
export type UseSimulationCallInput =
  | {
      purpose: SimulationConversationPurpose.Assessment;
      assessmentId: string;
      exerciseId: string;
    }
  | {
      purpose: SimulationConversationPurpose.Preview;
      organizationId: string;
      roleAssessmentId: string;
      /** The draft as it stands in the editor, read at each dial. */
      exercise: VoiceCallExercise;
    };

/** One tool call a Test call's persona made, for the debug rail. */
export type SimulationTestCallToolCall = {
  toolCall: SimulationPersonaToolCall;
  /** Milliseconds since the call went live. */
  atMs: number;
};

/** A running call: the controller the call UI drives, and what only a Test call shows. */
export type SimulationCallRuntime = {
  controller: SimulationCallController;
  /** Always empty on a candidate's call. */
  toolCalls: readonly SimulationTestCallToolCall[];
  /** Why the call could not start, when the server said; null otherwise. */
  failureMessage: string | null;
};

/** A message the call runtime posts to its caller playback worklet. */
export type SimulationPlaybackCommand =
  | {
      kind: SimulationPlaybackMessageKind.Audio;
      /** The persona turn the chunk belongs to. */
      itemId: string;
      pcm: ArrayBuffer;
    }
  | { kind: SimulationPlaybackMessageKind.Flush; itemId: string };

/** A message the caller playback worklet posts back. */
export type SimulationPlaybackReport =
  | {
      kind: SimulationPlaybackMessageKind.Flushed;
      itemId: string;
      /** How much of the turn's audio played before the flush. */
      playedMs: number;
    }
  | { kind: SimulationPlaybackMessageKind.Speaking; isSpeaking: boolean };

/** What checking a voice call scenario against the readiness checklist reads. */
export type AssessSimulationReadinessInput = SimulationExerciseTimingInput & {
  /** Whether a Test call was made against the scenario as it stands now. */
  isTestedSinceEdit: boolean;
};

/** What the browser needs to open a simulation call socket. */
export type SimulationCallAccess = {
  /** Null for a pre-flight probe, which holds no conversation. */
  conversationId: string | null;
  wsUrl: string;
  token: string;
};

/** What the simulation voice model costs per token, by modality, in nano-USD. */
export type SimulationVoicePrice = {
  textInputNanoUsd: number;
  audioInputNanoUsd: number;
  textOutputNanoUsd: number;
  audioOutputNanoUsd: number;
};

/** Tokens one voice session used, split the way the voice model bills them. */
export type SimulationVoiceUsage = {
  textInputTokens: number;
  audioInputTokens: number;
  textOutputTokens: number;
  audioOutputTokens: number;
};

/** One spoken turn of a simulation conversation, as the transcript stores it. */
export type SimulationTranscriptTurn = {
  ordinal: number;
  speaker: SimulationSpeaker;
  text: string;
  /** For a persona turn cut off by the candidate, roughly what was played; else null. */
  heardText: string | null;
  /** Milliseconds from the call going live. */
  startedMs: number;
  endedMs: number;
  interrupted: boolean;
};

/** What compiling a voice call persona prompt reads. */
export type CompileVoiceCallPersonaPromptInput = {
  exercise: VoiceCallExercise;
  /** The hiring company, the one real company the persona may name. */
  organizationName: string;
};

/** The persona prompt and tools a voice call's model session is opened with. */
export type CompiledVoiceCallPersona = {
  systemInstruction: string;
  tools: FunctionDeclaration[];
  promptVersion: number;
};

/** A hidden fact and whether the persona appears to have said it on a Test call. */
export type SimulationRevealedHiddenFact = {
  hiddenFact: SimulationHiddenFact;
  isRevealed: boolean;
};

/** What working out which hidden facts a Test call's persona has said reads. */
export type FindRevealedHiddenFactsInput = {
  hiddenFacts: readonly SimulationHiddenFact[];
  personaLines: readonly string[];
};

/** What working out when an unanswered call connects on its own reads. */
export type ResolveSimulationAutoAnswerAtInput = {
  dueAt: Date;
  maxCallMinutes: number;
};
