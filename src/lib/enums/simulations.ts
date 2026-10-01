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
  /** A Test call made since the scenario last changed; advisory. */
  TestedSinceEdit = "tested_since_edit",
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

// Stored in `simulation_conversation.end_reason`; kept in sync with
// `simulationCallEndReasonEnum` in `schema.ts`.
/** How a simulation call ended. */
export enum SimulationCallEndReason {
  CandidateHungUp = "candidate_hung_up",
  CallerHungUp = "caller_hung_up",
  CallCapReached = "call_cap_reached",
  TimeExpired = "time_expired",
  /** The candidate never came back before the assessment was collected. */
  ConnectionLost = "connection_lost",
  /** The assessment was cancelled while the call was live. */
  Cancelled = "cancelled",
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

// Stored in `simulation_conversation.audio_output`; kept in sync with `schema.ts`.
/** How the candidate will hear the caller. */
export enum SimulationAudioOutput {
  Headphones = "headphones",
  Speakers = "speakers",
}

// TS-only: an `end_call` argument, recorded in the event's payload jsonb.
/** How the caller felt the call went when they hung up; context for the judge, never a score. */
export enum SimulationCallOutcome {
  Resolved = "resolved",
  PartiallyResolved = "partially_resolved",
  GaveUp = "gave_up",
  EscalatedToSupervisor = "escalated_to_supervisor",
  AbusiveAgent = "abusive_agent",
}

// TS-only: the names the persona's tools are declared under.
/** A tool the voice persona can call mid-conversation. */
export enum SimulationPersonaTool {
  EndCall = "end_call",
  SetMood = "set_mood",
}

// Stored in `simulation_conversation.purpose`; kept in sync with `schema.ts`.
/** Why a simulation conversation was held: a candidate's attempt or a recruiter's Test call. */
export enum SimulationConversationPurpose {
  Assessment = "assessment",
  Preview = "preview",
}

// Stored in `simulation_conversation.modality`; kept in sync with `schema.ts`.
/** How the candidate and the persona talk. */
export enum SimulationModality {
  Voice = "voice",
}

// Stored in `simulation_conversation.status`; kept in sync with `schema.ts`.
/** Where a simulation conversation stands on the server. */
export enum SimulationConversationStatus {
  /** Created, but the persona has not spoken yet; never counts against the candidate. */
  Pending = "pending",
  Live = "live",
  Ended = "ended",
}

// Stored in `simulation_conversation.provider`; kept in sync with `schema.ts`.
/** The realtime voice model service a conversation ran on. */
export enum SimulationVoiceProvider {
  GeminiLive = "gemini_live",
}

// Stored in `simulation_conversation_turn.speaker`; kept in sync with `schema.ts`.
/** Who said one turn of a simulation conversation. */
export enum SimulationSpeaker {
  Candidate = "candidate",
  Persona = "persona",
}

// Stored in `simulation_conversation_event.kind`; kept in sync with `schema.ts`.
/** One thing that happened on a simulation call that is not a spoken turn. */
export enum SimulationConversationEventKind {
  Connected = "connected",
  ConnectionDropped = "connection_dropped",
  ConnectionResumed = "connection_resumed",
  ProviderReconnected = "provider_reconnected",
  NoteInjected = "note_injected",
  ToolCalled = "tool_called",
  MoodChanged = "mood_changed",
  WrapUpSent = "wrap_up_sent",
  CaptionsToggled = "captions_toggled",
  AudioOutputDeclared = "audio_output_declared",
  Ended = "ended",
}

// TS-only: the `purpose` claim of a call socket token.
/** What a simulation call socket was opened for. */
export enum SimulationCallTokenPurpose {
  Assessment = "assessment",
  Preview = "preview",
  /** The pre-flight reachability check: answered and closed, no conversation. */
  Probe = "probe",
}

// TS-only: the `kind` of a JSON frame the browser sends the call relay.
/** One control message from the browser to the call relay. */
export enum SimulationCallClientFrameKind {
  HangUp = "hang_up",
  Mute = "mute",
  PlaybackMark = "playback_mark",
  CaptionsToggled = "captions_toggled",
}

// TS-only: the `kind` of a JSON frame the call relay sends the browser.
/** One control message from the call relay to the browser. */
export enum SimulationCallServerFrameKind {
  Ready = "ready",
  PersonaTurnStarted = "persona_turn_started",
  PersonaTurnEnded = "persona_turn_ended",
  Interrupted = "interrupted",
  Caption = "caption",
  State = "state",
  Ended = "ended",
  Error = "error",
  Superseded = "superseded",
  ProbeOk = "probe_ok",
  /** Test calls only: the persona's mood and tool calls. */
  Debug = "debug",
}

// TS-only: the `kind` of a message to or from the playback worklet, whose plain
// script in public/worklets spells the same strings.
/** One message between the call runtime and its caller playback worklet. */
export enum SimulationPlaybackMessageKind {
  Audio = "audio",
  Flush = "flush",
  Flushed = "flushed",
  Speaking = "speaking",
}

// TS-only: pre-flight UI state, never stored.
/** Whether the browser reached the call relay in pre-flight. */
export enum SimulationRelayProbeStatus {
  Checking = "checking",
  Reachable = "reachable",
  Blocked = "blocked",
}

// TS-only: the `phase` of a relay `state` frame.
/** Where the relay says a live call stands. */
export enum SimulationCallPhase {
  Connecting = "connecting",
  Live = "live",
  Reconnecting = "reconnecting",
  Ending = "ending",
}

// TS-only: the `code` of a relay `error` frame; no provider text is forwarded.
/** Why the relay could not carry a call. */
export enum SimulationCallErrorCode {
  ProviderUnavailable = "provider_unavailable",
  CallEnded = "call_ended",
  Internal = "internal",
}

// TS-only: WebSocket close codes the call upgrade uses, mirroring the copilot's.
/** Why the call relay refused or closed a socket. */
export enum SimulationCallCloseCode {
  Normal = 1000,
  Unauthorized = 4401,
  Forbidden = 4403,
  NotFound = 4404,
  Superseded = 4409,
}
