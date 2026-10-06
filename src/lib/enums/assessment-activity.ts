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
