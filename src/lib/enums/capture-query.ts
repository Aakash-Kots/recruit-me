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
}

/** Which L1 table one row of a capture window comes from. */
export enum CaptureWindowRowKind {
  Turn = "turn",
  Span = "span",
  CodeChange = "code_change",
  HumanAction = "human_action",
  Commit = "commit",
  MediaCoverage = "media_coverage",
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
