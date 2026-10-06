// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Where a capture view's rows were loaded from. */
export enum CaptureViewSourceKind {
  /** One frozen session record, with the annotation runs its reader pins. */
  Record = "record",
}

/** How a capture window's range is given. */
export enum CaptureWindowRangeKind {
  Time = "time",
  Turns = "turns",
}

/** Which L1 table or observation lane one row of a capture window comes from. */
export enum CaptureWindowRowKind {
  Turn = "turn",
  Span = "span",
  CodeChange = "code_change",
  HumanAction = "human_action",
  Commit = "commit",
  MediaCoverage = "media_coverage",
  ObservationStep = "observation_step",
  ObservationUnhookedAgent = "observation_unhooked_agent",
  ObservationSaidAloud = "observation_said_aloud",
  /** A stretch of the window no observed recording window covers. */
  NotWatched = "not_watched",
}

/** Whether a capture query could read the record it asked for. */
export enum CaptureQueryResultKind {
  Available = "available",
  Unavailable = "unavailable",
}

/** Why a capture query has no answer, as distinct from an answer of nothing. */
export enum CaptureQueryUnavailableReason {
  NotSubmitted = "not_submitted",
  NoCaptureScope = "no_capture_scope",
  RecordNotReady = "record_not_ready",
  NoIntentLabels = "no_intent_labels",
}

/** Whether a turn ran checks, and whether any of them failed. */
export enum CaptureTurnVerification {
  None = "none",
  Passed = "passed",
  Failed = "failed",
}

/** Why a stretch of a capture window has no recording observation. */
export enum CaptureNotWatchedReason {
  NoObservationRun = "no_observation_run",
  WindowUnreadable = "window_unreadable",
  WindowFailed = "window_failed",
  NotCovered = "not_covered",
}

/** Which text of a capture row a search hit matched. */
export enum CaptureSearchField {
  Prompt = "prompt",
  Reply = "reply",
  Plan = "plan",
  AgentCommand = "agent_command",
  TerminalCommand = "terminal_command",
  CommitMessage = "commit_message",
  ScreenStep = "screen_step",
  ScreenAi = "screen_ai",
  SaidAloud = "said_aloud",
}

/** What a capture evidence key points at, by its prefix. */
export enum CaptureEvidenceKeyKind {
  /** `S:`, an agent session or sub-agent. */
  Session = "session",
  /** `E:`, a turn, span or human action. */
  Event = "event",
  /** `D:`, a code change. */
  Change = "change",
  /** `R:`, a recording coverage stretch or gap. */
  Media = "media",
  /** `O:`, a recording observation. */
  Observation = "observation",
}

/** What one resolved capture evidence key turned out to name. */
export enum CaptureEvidenceResolutionKind {
  Session = "session",
  Turn = "turn",
  Span = "span",
  HumanAction = "human_action",
  CodeChange = "code_change",
  Media = "media",
  Observation = "observation",
  /** A well-formed capture key the view holds no row for. */
  Missing = "missing",
}

/** Which resolver answered an evidence key: the capture view or the assessment's GitHub record. */
export enum ResolvedEvidenceKind {
  Capture = "capture",
  Github = "github",
}

// TS-only: how a resolved dashboard's "how they worked" section renders.
/** Where an attempt's capture stands for one audience: nothing, withheld, live, being summarised, or frozen into a record. */
export enum WorkingWithAiKind {
  NoCapture = "no_capture",
  PendingSubmission = "pending_submission",
  InProgress = "in_progress",
  Processing = "processing",
  Available = "available",
}
