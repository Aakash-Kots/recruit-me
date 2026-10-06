// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Never stored, so there is no matching pgEnum; it only labels a signal for
// logging and for merging bursts into one frame.
/** Which kind of write announced that an assessment's activity changed. */
export enum AssessmentActivitySignalSource {
  Github = "github",
  Harness = "harness",
}

/** Event names on a candidate's assessment activity stream. */
export enum AssessmentActivityStreamEvent {
  Ready = "ready",
  Changed = "changed",
}

/** Where the candidate page's connection to its activity stream stands. */
export enum AssessmentActivityStreamStatus {
  Connecting = "connecting",
  Open = "open",
  Down = "down",
  /** The server refused the stream, most likely because the attempt ended. */
  Forbidden = "forbidden",
}

/** What keeps the candidate page current: nothing, the stream, or a poll. */
export enum LiveActivityMode {
  Idle = "idle",
  Streaming = "streaming",
  Polling = "polling",
}
