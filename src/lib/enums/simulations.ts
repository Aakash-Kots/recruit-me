// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// TS-only: exercises live in jsonb, so no column is typed by this.
/** The kind of task one exercise inside a simulation is; it picks the exercise's runtime. */
export enum SimulationExerciseType {
  VoiceCall = "voice_call",
}

// TS-only: stored inside the exercises jsonb.
/** How heated the caller starts the call. */
export enum SimulationPersonaTemperament {
  Frustrated = "frustrated",
  Angry = "angry",
  Irate = "irate",
}

// TS-only: stored inside the exercises jsonb. Our own names, so changing the
// voice provider changes one mapping, never a saved scenario.
/** The voice a caller speaks in. */
export enum SimulationPersonaVoice {
  FirmFemale = "firm_female",
  BrightFemale = "bright_female",
  YoungFemale = "young_female",
  CalmMale = "calm_male",
  ExcitableMale = "excitable_male",
  FirmMale = "firm_male",
}

// TS-only: picks a starter scenario in the wizard and the studio.
/** One starter scenario a recruiter can begin a voice call from. */
export enum SimulationScenarioTemplateKey {
  DoubleCharge = "double_charge",
  LateDelivery = "late_delivery",
  B2bOutage = "b2b_outage",
}

// TS-only: something an exercise still needs before it can be published or sent.
/** One thing a simulation exercise is missing before a candidate can take it. */
export enum SimulationScenarioGap {
  Title = "title",
  CallerName = "caller_name",
  AcceptableResolution = "acceptable_resolution",
  CallTooLong = "call_too_long",
}

// TS-only: what the studio's checklist ticks off for a voice call, in the order
// a candidate meets it. Some are advisory; the rest mirror the scenario gaps.
/** One thing a good voice call scenario has. */
export enum SimulationReadinessCheck {
  Title = "title",
  CaseNotes = "case_notes",
  CallerName = "caller_name",
  HiddenFact = "hidden_fact",
  AcceptableResolution = "acceptable_resolution",
  MustDo = "must_do",
  ReadingTime = "reading_time",
}

// Stored in `assessment.disclosure_version`, read by kind: a simulation's
// version numbers are its own and never compared with a code assessment's.
/** Which version of the simulation disclosure a candidate accepted under. */
export enum SimulationDisclosureVersion {
  V1 = 1,
  V2 = 2,
}

// Stored in `assessment.recording_consent_version`, read by kind.
/** Which version of the call recording consent a candidate agreed to. */
export enum SimulationCallRecordingConsentVersion {
  V1 = 1,
  V2 = 2,
}

// TS-only: the state a call panel renders, produced by a call controller.
/** Where a simulation call stands, from the candidate's side. */
export enum SimulationCallStatus {
  Idle = "idle",
  Connecting = "connecting",
  Live = "live",
  Reconnecting = "reconnecting",
  Ended = "ended",
  Failed = "failed",
  Superseded = "superseded",
}

// TS-only: why a call could not connect or dropped for good.
/** Why a simulation call failed. */
export enum SimulationCallFailureCode {
  ProviderUnavailable = "provider_unavailable",
  MicrophoneUnavailable = "microphone_unavailable",
  ConnectionLost = "connection_lost",
}

// TS-only: why a call that connected ended.
/** How a simulation call ended. */
export enum SimulationCallEndReason {
  CandidateHungUp = "candidate_hung_up",
  CallerHungUp = "caller_hung_up",
  CallCapReached = "call_cap_reached",
  TimeExpired = "time_expired",
}

// TS-only: the pre-flight check rows on a simulation's start screen.
/** One check a candidate passes before starting a simulation. */
export enum SimulationPreflightCheck {
  Screen = "screen",
  Camera = "camera",
  Microphone = "microphone",
  Speaker = "speaker",
  Headphones = "headphones",
  BrowserSupport = "browser_support",
  QuietSpace = "quiet_space",
}

// TS-only: where the one-click capture of the screen, camera and mic stands.
/** How far a simulation's pre-flight has got sharing the screen, camera and mic. */
export enum SimulationCapturePreflightStatus {
  Idle = "idle",
  RequestingScreen = "requesting_screen",
  /** A window or a tab was shared instead of the entire screen. */
  WrongSurface = "wrong_surface",
  ScreenDenied = "screen_denied",
  RequestingDevices = "requesting_devices",
  DevicesDenied = "devices_denied",
  Live = "live",
}

// TS-only: the candidate's answer to the headphones row.
/** How the candidate will hear the caller. */
export enum SimulationAudioOutput {
  Headphones = "headphones",
  Speakers = "speakers",
}
