import { CallKind, CallLinkKind, CallStatus } from "@/lib/enums/calls";
import { StatusTone } from "@/lib/enums/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Display copy for what a call is for. */
export const CALL_KIND_LABELS: Record<CallKind, string> = {
  [CallKind.Intro]: "Intro call",
  [CallKind.Technical]: "Technical call",
  [CallKind.Founder]: "Founder call",
  [CallKind.Final]: "Final call",
  [CallKind.Custom]: "Call",
};

/** Display copy for where a call stands. */
export const CALL_STATUS_LABELS: Record<CallStatus, string> = {
  [CallStatus.Scheduled]: "Scheduled",
  [CallStatus.Completed]: "Completed",
  [CallStatus.Cancelled]: "Cancelled",
  [CallStatus.NoShow]: "No-show",
};

// A scheduled call whose end time has passed reads as an amber "No outcome";
// that is derived from its time where it is shown, not stored as a status.
/** Colour of where a call stands. */
export const CALL_STATUS_TONES: Record<CallStatus, StatusTone> = {
  [CallStatus.Scheduled]: StatusTone.Green,
  [CallStatus.Completed]: StatusTone.Purple,
  [CallStatus.Cancelled]: StatusTone.Gray,
  [CallStatus.NoShow]: StatusTone.Red,
};

/** Display copy for which service a saved link points at. */
export const CALL_LINK_KIND_LABELS: Record<CallLinkKind, string> = {
  [CallLinkKind.Zoom]: "Zoom",
  [CallLinkKind.GoogleMeet]: "Google Meet",
  [CallLinkKind.MicrosoftTeams]: "Microsoft Teams",
  [CallLinkKind.CalCom]: "Cal.com",
  [CallLinkKind.Calendly]: "Calendly",
  [CallLinkKind.Other]: "Other",
};

// A booking page hands out a time rather than being one, so the form says the
// candidate picks and a member fills the slot in afterwards. Cosmetic only:
// nothing here talks to either service.
/** Link kinds that are a booking page rather than a room to walk into. */
export const CALL_BOOKING_LINK_KINDS: readonly CallLinkKind[] = [
  CallLinkKind.CalCom,
  CallLinkKind.Calendly,
];

// A no-show is an outcome recorded after the fact, so it travels with the
// summary rather than with the cancellation that happened beforehand.
/** The statuses that close out a call that has already happened. */
export const CALL_OUTCOME_STATUSES = [
  CallStatus.Completed,
  CallStatus.NoShow,
] as const;

// Cancelled is left out because a cancelled call has to disappear from the
// candidate's list; no-show is left out because it is the workspace's
// judgement about the candidate rather than something they can act on.
/** The call statuses a candidate is ever shown. */
export const CANDIDATE_VISIBLE_CALL_STATUSES: readonly CallStatus[] = [
  CallStatus.Scheduled,
  CallStatus.Completed,
];

/** The lengths the schedule form offers, in minutes. */
export const CALL_DURATION_OPTIONS: readonly number[] = [15, 30, 45, 60, 90];

/** The length a new call is proposed at, in minutes. */
export const CALL_DEFAULT_DURATION_MINUTES = 30;

/** Longest label a saved meeting link accepts, in characters. */
export const CALL_LINK_LABEL_MAX_CHARACTERS = 80;

/** Longest URL a saved meeting link or a one-off accepts, in characters. */
export const CALL_URL_MAX_CHARACTERS = 2000;

/** Longest summary written on a completed call, in characters. */
export const CALL_SUMMARY_MAX_CHARACTERS = 4000;

/** Shortest call the schedule form accepts, in minutes. */
export const CALL_MIN_DURATION_MINUTES = 5;

/** Longest call the schedule form accepts, in minutes. */
export const CALL_MAX_DURATION_MINUTES = 480;

// A call is a conversation, not a town hall: past this the workspace wants a
// meeting invite of its own rather than a lead record.
/** Most workspace people who can be put on one call. */
export const CALL_MAX_PARTICIPANTS = 20;

/** Label for a scheduled call whose end time has passed without a recorded outcome, always amber. */
export const CALL_AWAITING_OUTCOME_LABEL = "No outcome";
