import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// Retryable: collection ends the scope before it sends the event, so this can
// only be a write not yet visible, which a retry outlives.
/** The capture scope a session record freezes has not ended yet. */
export class SessionRecordScopeOpenError extends AppError {
  constructor(message = "The capture scope has not ended yet") {
    super("SESSION_RECORD_SCOPE_OPEN", message);
  }
}

/** The session record, or the scope it froze, no longer exists. */
export class SessionRecordNotFoundError extends AppError {
  constructor(message = "Session record not found") {
    super("SESSION_RECORD_NOT_FOUND", message);
  }
}

// Our own code wrote the record, so this means a TS enum lost a value its
// pgEnum still holds, never bad input.
/** A stored session record holds a value the app no longer knows. */
export class SessionRecordUnreadableError extends AppError {
  constructor(message = "The stored session record could not be read") {
    super("SESSION_RECORD_UNREADABLE", message);
  }
}
