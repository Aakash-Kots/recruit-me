import {
  SimulationCallRecordingConsentVersion,
  SimulationDisclosureVersion,
  SimulationPersonaTemperament,
  SimulationPersonaVoice,
  SimulationReadinessCheck,
  SimulationScenarioGap,
} from "@/lib/enums/simulations";
import type {
  SimulationCallRecordingConsent,
  SimulationDisclosure,
  SimulationPersonaVoiceOption,
} from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Time limits */
// /////////////////////////////////////////////

/** Shortest time limit a simulation may set, in minutes. */
export const SIMULATION_TIME_LIMIT_MIN_MINUTES = 10;

/** Longest time limit a simulation may set, in minutes. */
export const SIMULATION_TIME_LIMIT_MAX_MINUTES = 45;

/** The time limit a new simulation starts with, in minutes. */
export const SIMULATION_TIME_LIMIT_DEFAULT_MINUTES = 20;

/** The time limits the setup offers as one-tap presets, in minutes. */
export const SIMULATION_TIME_LIMIT_PRESETS_MINUTES: readonly number[] = [
  15, 20, 30, 45,
];

/** Shortest call cap a voice call may set, in minutes. */
export const SIMULATION_CALL_MIN_MINUTES = 3;

/** Longest call cap a voice call may set, in minutes. */
export const SIMULATION_CALL_MAX_MINUTES = 15;

/** The call cap a new voice call starts with, in minutes. */
export const SIMULATION_CALL_DEFAULT_MINUTES = 8;

// The call cap must leave this much of the time limit for reading the case notes.
/** Minutes of the time limit kept free of the call for reading. */
export const SIMULATION_MIN_READING_MINUTES = 3;

// /////////////////////////////////////////////
/* Field limits */
// /////////////////////////////////////////////

/** The longest exercise title. */
export const SIMULATION_TITLE_MAX_CHARS = 120;

/** The longest "who you are" line in the candidate brief. */
export const SIMULATION_BRIEF_ROLE_MAX_CHARS = 400;

/** The longest "what the ticket shows" text in the candidate brief. */
export const SIMULATION_BRIEF_SITUATION_MAX_CHARS = 1_500;

/** The longest policies markdown in the candidate brief. */
export const SIMULATION_BRIEF_POLICIES_MAX_CHARS = 4_000;

/** The longest single can- or can't-offer line. */
export const SIMULATION_OFFER_MAX_CHARS = 200;

/** The most can-offer, and separately can't-offer, lines. */
export const SIMULATION_OFFERS_MAX = 10;

/** The longest caller name. */
export const SIMULATION_CALLER_NAME_MAX_CHARS = 60;

/** The longest caller background. */
export const SIMULATION_CALLER_BACKGROUND_MAX_CHARS = 1_200;

/** The longest speaking-style note. */
export const SIMULATION_CALLER_SPEAKING_STYLE_MAX_CHARS = 400;

/** The longest opening line. */
export const SIMULATION_CALLER_OPENING_LINE_MAX_CHARS = 300;

/** The longest description of what the caller wants. */
export const SIMULATION_CALLER_WANTS_MAX_CHARS = 600;

/** The longest hidden fact. */
export const SIMULATION_HIDDEN_FACT_MAX_CHARS = 400;

/** The longest condition for revealing a hidden fact. */
export const SIMULATION_HIDDEN_FACT_REVEAL_MAX_CHARS = 300;

/** The most hidden facts one caller holds. */
export const SIMULATION_HIDDEN_FACTS_MAX = 8;

/** The share of a hidden fact's key words a Test call's caller must say for it to count as revealed. */
export const SIMULATION_HIDDEN_FACT_REVEAL_TOKEN_RATIO = 0.6;

/** Words shorter than this are too common to say whether a hidden fact came out. */
export const SIMULATION_HIDDEN_FACT_MIN_TOKEN_CHARS = 4;

/** The longest calms-when or escalates-when description. */
export const SIMULATION_REACTION_MAX_CHARS = 600;

/** The longest hangs-up-when description. */
export const SIMULATION_HANGS_UP_MAX_CHARS = 400;

/** The longest single resolution line. */
export const SIMULATION_RESOLUTION_MAX_CHARS = 300;

/** The most acceptable, and separately unacceptable, resolutions. */
export const SIMULATION_RESOLUTIONS_MAX = 6;

/** The longest must-do line. */
export const SIMULATION_MUST_DO_MAX_CHARS = 240;

/** The most must-dos one voice call scores against. */
export const SIMULATION_MUST_DO_MAX = 6;

// /////////////////////////////////////////////
/* Caller */
// /////////////////////////////////////////////

/** How each caller temperament is labelled in the editor. */
export const SIMULATION_TEMPERAMENT_LABELS: Record<
  SimulationPersonaTemperament,
  string
> = {
  [SimulationPersonaTemperament.Frustrated]: "Frustrated",
  [SimulationPersonaTemperament.Angry]: "Angry",
  [SimulationPersonaTemperament.Irate]: "Irate",
};

// Provisional: picked before any real call was heard, so expect the list to change.
/** The voices a caller can speak in, as the editor's picker offers them. */
export const SIMULATION_PERSONA_VOICES: readonly SimulationPersonaVoiceOption[] =
  [
    {
      voice: SimulationPersonaVoice.FirmFemale,
      label: "Firm",
      description: "Female, clear and businesslike",
      sampleUrl: "/simulation-voices/firm_female.wav",
    },
    {
      voice: SimulationPersonaVoice.BrightFemale,
      label: "Bright",
      description: "Female, lively and quick",
      sampleUrl: "/simulation-voices/bright_female.wav",
    },
    {
      voice: SimulationPersonaVoice.YoungFemale,
      label: "Young",
      description: "Female, younger and casual",
      sampleUrl: "/simulation-voices/young_female.wav",
    },
    {
      voice: SimulationPersonaVoice.CalmMale,
      label: "Calm",
      description: "Male, low and measured",
      sampleUrl: "/simulation-voices/calm_male.wav",
    },
    {
      voice: SimulationPersonaVoice.ExcitableMale,
      label: "Excitable",
      description: "Male, fast and animated",
      sampleUrl: "/simulation-voices/excitable_male.wav",
    },
    {
      voice: SimulationPersonaVoice.FirmMale,
      label: "Firm",
      description: "Male, direct and steady",
      sampleUrl: "/simulation-voices/firm_male.wav",
    },
  ];

// One table to change when the provider or the shortlist changes; saved
// scenarios only ever store our own names.
/** The Gemini prebuilt voice each of our caller voices speaks in. */
export const SIMULATION_VOICE_PROVIDER_NAMES: Record<
  SimulationPersonaVoice,
  string
> = {
  [SimulationPersonaVoice.FirmFemale]: "Kore",
  [SimulationPersonaVoice.BrightFemale]: "Aoede",
  [SimulationPersonaVoice.YoungFemale]: "Leda",
  [SimulationPersonaVoice.CalmMale]: "Charon",
  [SimulationPersonaVoice.ExcitableMale]: "Fenrir",
  [SimulationPersonaVoice.FirmMale]: "Orus",
};

// /////////////////////////////////////////////
/* Readiness */
// /////////////////////////////////////////////

/** What each blocking scenario gap tells the recruiter. */
export const SIMULATION_SCENARIO_GAP_MESSAGES: Record<
  SimulationScenarioGap,
  string
> = {
  [SimulationScenarioGap.Title]: "Give the call a title",
  [SimulationScenarioGap.CallerName]: "Name the caller",
  [SimulationScenarioGap.AcceptableResolution]:
    "Add at least one acceptable resolution",
  [SimulationScenarioGap.CallTooLong]: `Leave at least ${SIMULATION_MIN_READING_MINUTES} minutes of the time limit for reading before the call`,
};

/** The label each simulation readiness checklist item is shown with. */
export const SIMULATION_READINESS_LABELS: Record<
  SimulationReadinessCheck,
  string
> = {
  [SimulationReadinessCheck.Title]: "Call title",
  [SimulationReadinessCheck.CaseNotes]: "Policies and an offer",
  [SimulationReadinessCheck.CallerName]: "Caller name",
  [SimulationReadinessCheck.HiddenFact]: "A hidden fact",
  [SimulationReadinessCheck.AcceptableResolution]: "An acceptable resolution",
  [SimulationReadinessCheck.MustDo]: "A must-do",
  [SimulationReadinessCheck.ReadingTime]: "Time to read",
  [SimulationReadinessCheck.TestedSinceEdit]: "A Test call since the last edit",
};

// /////////////////////////////////////////////
/* Call */
// /////////////////////////////////////////////

// The call always gets its full cap: it connects on its own once the time left
// is the cap plus this buffer.
/** Seconds of slack kept between an auto-answered call's cap and the deadline. */
export const SIMULATION_AUTO_ANSWER_BUFFER_SECONDS = 60;

/** Seconds before an auto-answer that the candidate is warned. */
export const SIMULATION_AUTO_ANSWER_WARNING_SECONDS = 60;

/** The two pitches of one ring, played one after the other. */
export const SIMULATION_RING_TONES_HZ: readonly number[] = [480, 440];

/** How long each ring pitch plays, in milliseconds. */
export const SIMULATION_RING_TONE_MS = 400;

/** How often the phone rings while the call waits to be answered, in milliseconds. */
export const SIMULATION_RING_INTERVAL_MS = 3_000;

// Echo cancellation keeps a caller on speakers from hearing itself and talking
// over its own voice.
/** The microphone capture a simulation asks the browser for. */
export const SIMULATION_MICROPHONE_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

/** What the candidate is told about the call in one line, before they answer. */
export const SIMULATION_CALL_ESSENTIALS = [
  "AI caller",
  "screen and camera recorded",
  "transcript evaluated by AI",
] as const;

// /////////////////////////////////////////////
/* Persona */
// /////////////////////////////////////////////

// Stamped on every conversation row; bump it whenever the compiled text changes
// shape, so a transcript can be traced to the prompt that produced it.
/** The version of the compiled voice call persona prompt. */
export const SIMULATION_PERSONA_PROMPT_VERSION = 1;

// The candidate is told up front the caller is an AI (07); breaking the fiction
// mid-call is what this guards. True swaps in a one-line in-character admission.
/** Whether a persona asked if it is an AI admits it rather than deflecting. */
export const SIMULATION_PERSONA_ADMITS_AI = false;

/** Whether personas are given the `set_mood` tool, so Test calls and reviews see mood. */
export const SIMULATION_PERSONA_MOOD_TOOL_ENABLED = true;

/** The lowest mood level `set_mood` accepts: calm. */
export const SIMULATION_PERSONA_MOOD_MIN = 1;

/** The highest mood level `set_mood` accepts: furious. */
export const SIMULATION_PERSONA_MOOD_MAX = 5;

/** The longest reason the persona may give for a mood change. */
export const SIMULATION_PERSONA_MOOD_REASON_MAX_CHARS = 200;

// /////////////////////////////////////////////
/* Call runtime */
// /////////////////////////////////////////////

/** Where the call relay's socket is served on the Hono server. */
export const SIMULATION_CALL_WS_PATH = "/api/simulations/call";

/** The audience a call socket token is minted for. */
export const SIMULATION_CALL_TOKEN_AUDIENCE = "simulation_call";

// Only needs to live until the socket upgrades; a reconnect mints a fresh one.
/** Seconds a call socket token stays valid. */
export const SIMULATION_CALL_TOKEN_TTL_SECONDS = 120;

/** Seconds a pre-flight reachability token stays valid. */
export const SIMULATION_PREFLIGHT_TOKEN_TTL_SECONDS = 60;

/** Milliseconds a call may sit connecting before it shows as failed. */
export const SIMULATION_CONNECT_TIMEOUT_MS = 10_000;

// A reload or a Wi-Fi blip, without paying for an idle provider session for long.
/** Milliseconds the relay holds the voice session for a candidate whose socket dropped. */
export const SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS = 30_000;

/** The first wait before the browser redials a dropped call socket, in milliseconds. */
export const SIMULATION_CALL_RECONNECT_BASE_DELAY_MS = 500;

/** The longest wait between redials of a dropped call socket, in milliseconds. */
export const SIMULATION_CALL_RECONNECT_MAX_DELAY_MS = 5_000;

/** The most a redial's wait is stretched at random, as a share of the backoff. */
export const SIMULATION_CALL_RECONNECT_JITTER_RATIO = 0.5;

/** The sample rate the browser captures the microphone at for the voice model. */
export const SIMULATION_CAPTURE_SAMPLE_RATE_HZ = 16_000;

/** The sample rate the voice model speaks at. */
export const SIMULATION_PLAYBACK_SAMPLE_RATE_HZ = 24_000;

/** Where the microphone capture worklet is served from. */
export const SIMULATION_CAPTURE_WORKLET_URL = "/worklets/simulation-capture.js";

/** Where the caller playback worklet is served from. */
export const SIMULATION_PLAYBACK_WORKLET_URL =
  "/worklets/simulation-playback.js";

/** The name the capture worklet registers its processor under. */
export const SIMULATION_CAPTURE_PROCESSOR_NAME = "simulation-capture";

/** The name the playback worklet registers its processor under. */
export const SIMULATION_PLAYBACK_PROCESSOR_NAME = "simulation-playback";

/** Milliseconds of microphone audio in each chunk sent to the relay. */
export const SIMULATION_CAPTURE_CHUNK_MS = 20;

// Enough to ride out network jitter without a delay the candidate notices.
/** Milliseconds of caller audio buffered before playback starts. */
export const SIMULATION_PLAYBACK_PREBUFFER_MS = 80;

// Bridges the gaps between audio chunks, so the speaking indicator doesn't flicker.
/** Milliseconds of silence before the caller counts as no longer speaking. */
export const SIMULATION_PLAYBACK_IDLE_MS = 250;

/** The longest an ended call waits for the caller's goodbye to finish playing. */
export const SIMULATION_PLAYBACK_DRAIN_MAX_MS = 5_000;

// A redial would only repeat these, so the call shows as over and the page
// refreshes to wherever the assessment now stands.
/** Action error codes that mean the call can never be dialled again. */
export const SIMULATION_CALL_OVER_ERROR_CODES: ReadonlySet<string> = new Set([
  "SIMULATION_CALL_ENDED",
  "SIMULATION_CALL_NOT_LIVE",
]);

// Our bill from Test-call loops; enforced by counting the org's preview rows.
/** The most Test calls one organization may start in a day. */
export const SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY = 30;

/** The longest a Test call runs, in minutes, whatever the scenario's cap. */
export const SIMULATION_PREVIEW_MAX_CALL_MINUTES = 5;

/** The exercise id a Test call's conversation is stored under. */
export const SIMULATION_PREVIEW_EXERCISE_ID = "preview";

// /////////////////////////////////////////////
/* Disclosure and consent */
// /////////////////////////////////////////////

// The words are specified in 07-consent-and-safeguards.md. A change of policy is
// a new entry here, never an edit to an existing one.
/** Every version of the simulation disclosure, oldest first. */
export const SIMULATION_DISCLOSURES: readonly SimulationDisclosure[] = [
  {
    version: SimulationDisclosureVersion.V1,
    seen: [
      "when you accepted, started, and finished",
      "a recording of the call's audio: your microphone and the caller's voice, from when the call connects until it ends",
      "a written transcript of the call, made automatically",
      "an evaluation of the transcript by an AI model, with quotes from the call as evidence, shown to the hiring team",
      "call details: how long it lasted, how it ended, and any moments the connection dropped",
    ],
    notSeen: [
      "your camera or your screen: nothing is recorded but the call audio",
      "your face, your accent, your tone of voice or your emotions: none of these are analysed or scored",
      "a voiceprint: your voice is never used to identify you",
      "anything before the call connects or after it ends",
    ],
    howItWorks: [
      "the caller is an AI playing a customer, not a real person",
      "your voice is sent live to an AI model provided by Google (Gemini) so the caller can hear and answer you; Google does not use it to train its models",
      "the hiring team decides; the AI's evaluation is a recommendation",
      "if you need an adjustment, such as more time, captions, or a written alternative, ask the hiring team before you start",
    ],
  },
  {
    version: SimulationDisclosureVersion.V2,
    seen: [
      "when you accepted, started, and finished",
      "a recording of your entire screen, your camera and your microphone, from when you press Start until the assessment ends",
      "the caller's voice, as you heard it",
      "a written transcript of the call, made automatically",
      "an evaluation of the transcript by an AI model, with quotes from the call as evidence, shown to the hiring team",
      "call details: how long it lasted, how it ended, and any moments the connection dropped",
    ],
    notSeen: [
      "your face, your accent, your tone of voice or your emotions: none of these are analysed or scored; your camera and screen are watched only by the hiring team",
      "a voiceprint or a face scan: your voice and face are never used to identify you",
      "anything before you press Start or after the assessment ends",
    ],
    howItWorks: [
      "the caller is an AI playing a customer, not a real person",
      "your voice is sent live to an AI model provided by Google (Gemini) so the caller can hear and answer you; Google does not use it to train its models",
      "your screen and camera are never sent to an AI model",
      "the hiring team decides; the AI's evaluation is a recommendation",
      "if you need an adjustment, such as more time, captions, or a written alternative, ask the hiring team before you start",
    ],
  },
];

/** The simulation disclosure a candidate accepting today accepts under. */
export const SIMULATION_DISCLOSURE_VERSION = SimulationDisclosureVersion.V2;

/** Every version of the call recording consent, oldest first. */
export const SIMULATION_CALL_RECORDING_CONSENTS: readonly SimulationCallRecordingConsent[] =
  [
    {
      version: SimulationCallRecordingConsentVersion.V1,
      points: [
        "the call's audio, your voice and the caller's, is recorded from when the call connects until it ends",
        "the recording and its transcript are available to the hiring team in the company's workspace",
        "recordings are deleted after the company's retention period; the transcript and evaluation are kept with your assessment",
      ],
    },
    {
      version: SimulationCallRecordingConsentVersion.V2,
      points: [
        "your entire screen, your camera and your microphone are recorded from when you press Start until the assessment ends, along with the caller's voice",
        "anything visible on your screen while recording is captured, so close anything private before you start",
        "the recording and its transcript are available to the hiring team in the company's workspace",
        "recordings are deleted after the company's retention period; the transcript and evaluation are kept with your assessment",
      ],
    },
  ];

/** The call recording consent a candidate accepting today agrees to. */
export const SIMULATION_CALL_RECORDING_CONSENT_VERSION =
  SimulationCallRecordingConsentVersion.V2;

/** The one box a candidate ticks to accept a simulation. */
export const SIMULATION_CONSENT_CHECKBOX_LABEL =
  "I understand the caller is an AI, and I agree to my screen, camera and the call being recorded, and the call transcribed and evaluated, as described.";
