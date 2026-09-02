// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Reserved by the envelope rather than by any one stream, so a domain event
// union never has to carry termination or failure cases of its own.
/** Envelope events every stream emits, whatever its payload type is. */
export enum EventStreamLifecycle {
  Error = "error",
  Done = "done",
}

/** What a decoded frame turned out to be, from the subscriber's point of view. */
export enum EventStreamClientEventKind {
  Message = "message",
  Failed = "failed",
  Completed = "completed",
}
