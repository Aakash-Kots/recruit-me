import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No call with that id exists in this workspace. */
export class CallNotFoundError extends AppError {
  constructor(message = "Call not found") {
    super("CALL_NOT_FOUND", message);
  }
}

/** No saved meeting link with that id exists in this workspace. */
export class CallLinkNotFoundError extends AppError {
  constructor(message = "Meeting link not found") {
    super("CALL_LINK_NOT_FOUND", message);
  }
}

// A call is the one thing a candidate can see, so who is listed on it is a
// workspace-scoped fact rather than a free-text invite list.
/** Someone put on a call is not in the workspace. */
export class CallParticipantNotMemberError extends AppError {
  constructor(message = "Everyone on a call has to be in the workspace") {
    super("CALL_PARTICIPANT_NOT_MEMBER", message);
  }
}

/** The call has already been completed, cancelled, or marked a no-show. */
export class CallNotScheduledError extends AppError {
  constructor(message = "This call has already been closed out") {
    super("CALL_NOT_SCHEDULED", message);
  }
}

/** The call or its meeting link could not be written. */
export class CallWriteError extends AppError {
  constructor(message = "Could not save the call") {
    super("CALL_WRITE_FAILED", message);
  }
}
