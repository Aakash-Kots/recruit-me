// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `call_kind` pgEnum in schema.ts. The kind is what the call is
// for, which is not the same as the stage the lead stands in: a workspace can
// run two technical calls without inventing a second stage for the pair.
/** What a scheduled conversation is for. */
export enum CallKind {
  Intro = "intro",
  Technical = "technical",
  Founder = "founder",
  Final = "final",
  Custom = "custom",
}

// Mirrors the `call_status` pgEnum in schema.ts. A call is never deleted, so
// every way one can end is a status the timeline keeps.
/** Where a call stands, from booked to closed out. */
export enum CallStatus {
  Scheduled = "scheduled",
  /** Moved to a new time, which is a new row: this one keeps its own url. */
  Rescheduled = "rescheduled",
  Completed = "completed",
  Cancelled = "cancelled",
  NoShow = "no_show",
}

// Mirrors the `call_link_kind` pgEnum in schema.ts. Purely descriptive: the
// platform never dials, hosts, or drives a calendar on any of these.
/** Which service a saved meeting link points at. */
export enum CallLinkKind {
  Zoom = "zoom",
  GoogleMeet = "google_meet",
  MicrosoftTeams = "microsoft_teams",
  CalCom = "cal_com",
  Calendly = "calendly",
  Other = "other",
}

// The one form serves both, because booking a call and moving one ask for the
// same six answers and only differ in what they are sent to.
/** Whether the call form is booking a new call or rewriting a booked one. */
export enum CallFormMode {
  Create = "create",
  Edit = "edit",
}

/** Which inline form a call card has open, if any. */
export enum CallCardForm {
  None = "none",
  Reschedule = "reschedule",
  Complete = "complete",
}

// Mirrors the `call_booking_source` pgEnum in schema.ts. Null on every row the
// manual path wrote, which is why nothing reads this without a fallback.
/** Who created the call: a person in this app, or a provider webhook. */
export enum CallBookingSource {
  Manual = "manual",
  CalCom = "cal_com",
}

// Derived at read time rather than stored, and deliberately has no `booked`
// value: a booked invite must keep resolving so later reschedules still land.
/** Whether a minted booking link will still attribute a booking. */
export enum CallBookingInviteStatus {
  Active = "active",
  Revoked = "revoked",
  Expired = "expired",
}

// Mirrors the `cal_unmatched_reason` pgEnum in schema.ts.
/** Why a verified booking could not be attributed to a lead. */
export enum CalUnmatchedReason {
  /** No token on the booking at all, usually a raw event-type link. */
  RefMissing = "ref_missing",
  RefUnknown = "ref_unknown",
  InviteRevoked = "invite_revoked",
  LeadDeleted = "lead_deleted",
}
