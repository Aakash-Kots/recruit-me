// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `session_record_status` pgEnum in schema.ts.
/** Where a session record's build stands; a ready record is never rewritten. */
export enum SessionRecordStatus {
  Building = "building",
  Ready = "ready",
  Failed = "failed",
}
