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

/** No booking invite with that token exists in this workspace. */
export class BookingInviteNotFoundError extends AppError {
  constructor(message = "Booking link not found") {
    super("BOOKING_INVITE_NOT_FOUND", message);
  }
}

/** The booking link was revoked and no longer attributes bookings. */
export class BookingInviteRevokedError extends AppError {
  constructor(message = "This booking link has been revoked") {
    super("BOOKING_INVITE_REVOKED", message);
  }
}

/** The booking link is past its expiry or its booking limit. */
export class BookingInviteExhaustedError extends AppError {
  constructor(message = "This booking link is no longer usable") {
    super("BOOKING_INVITE_EXHAUSTED", message);
  }
}

// The gate: under the pessimistic carrier an unverified link loses every
// booking silently, so sending one is refused rather than warned about.
/** The Cal.com link's hidden booking question has not been proven to work. */
export class CallLinkNotVerifiedError extends AppError {
  constructor(message = "Verify this Cal.com link before sending it") {
    super("CALL_LINK_NOT_VERIFIED", message);
  }
}

// Editing here would be overwritten by the next delivery, so the member would
// watch their own change snap back rather than being told it did not take.
/** The call is owned by Cal.com and can only be moved there. */
export class CallManagedExternallyError extends AppError {
  constructor(message = "This call is managed by Cal.com — reschedule it there") {
    super("CALL_MANAGED_EXTERNALLY", message);
  }
}

/** No unmatched booking with that id exists in this workspace. */
export class UnmatchedBookingNotFoundError extends AppError {
  constructor(message = "Unmatched booking not found") {
    super("UNMATCHED_BOOKING_NOT_FOUND", message);
  }
}
