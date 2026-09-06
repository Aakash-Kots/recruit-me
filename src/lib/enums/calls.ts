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
