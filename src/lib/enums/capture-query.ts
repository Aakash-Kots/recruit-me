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
