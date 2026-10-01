import type {
  SimulationCallEndReason,
  SimulationCallFailureCode,
  SimulationCallRecordingConsentVersion,
  SimulationCallStatus,
  SimulationDisclosureVersion,
  SimulationPersonaVoice,
  SimulationReadinessCheck,
  SimulationScenarioTemplateKey,
} from "@/lib/enums/simulations";
import type {
  SimulationCandidateBrief,
  SimulationExercise,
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

/** One line the caller said, as captions show it. */
export type SimulationCaptionLine = {
  id: string;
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
};

/** What working out when an unanswered call connects on its own reads. */
export type ResolveSimulationAutoAnswerAtInput = {
  dueAt: Date;
  maxCallMinutes: number;
};
