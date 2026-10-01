// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// TS-only: also the `stage` search param of the dev demo route.
/** The candidate screens the dev simulation demo can show, in the order a candidate meets them. */
export enum SimulationAssessmentDemoStage {
  Invited = "invited",
  Ready = "ready",
  StartWindowClosed = "start_window_closed",
  InProgress = "in_progress",
  Submitted = "submitted",
  TimeExpired = "time_expired",
  Declined = "declined",
}

// TS-only: also the `call` search param of the dev demo route. Each opens the
// running attempt's call in one state; the scripted controller moves on from there.
/** The call state the dev simulation demo's running attempt opens on. */
export enum SimulationAssessmentDemoCall {
  Ringing = "ringing",
  AutoAnswerWarning = "auto_answer_warning",
  Connecting = "connecting",
  Live = "live",
  Muted = "muted",
  Reconnecting = "reconnecting",
  Ended = "ended",
  CallFailed = "call_failed",
  MicrophoneRevoked = "microphone_revoked",
  ConnectionLost = "connection_lost",
  Superseded = "superseded",
  /** No call runtime connected, as every real page is until the runtime ships. */
  NoController = "no_controller",
}

/** The search params the dev simulation demo reads its scenario from. */
export enum SimulationAssessmentDemoParam {
  Stage = "stage",
  Call = "call",
}
