// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Not DB-backed: the delivery row stores the trigger as text, because a
// provider that adds a trigger without notice must not lose the delivery.
/** The Cal.com webhook triggers this platform recognises. */
export enum CalWebhookEvent {
  BookingCreated = "BOOKING_CREATED",
  BookingRescheduled = "BOOKING_RESCHEDULED",
  BookingCancelled = "BOOKING_CANCELLED",
  BookingRejected = "BOOKING_REJECTED",
  /** A confirmation-required event type emits this; a request is not yet a call. */
  BookingRequested = "BOOKING_REQUESTED",
  MeetingEnded = "MEETING_ENDED",
}
