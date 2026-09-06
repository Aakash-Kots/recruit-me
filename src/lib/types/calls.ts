import type {
  CallBookingSource,
  CallKind,
  CallLinkKind,
  CallStatus,
} from "@/lib/enums/calls";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One saved meeting link, as settings and the schedule form render it. */
export type CallLinkSummary = {
  id: string;
  label: string;
  url: string;
  kind: CallLinkKind;
  isDefault: boolean;
  /** Null until a booking through this link has come back carrying its token. */
  bookingFieldVerifiedAt: Date | null;
  createdAt: Date;
};

/** Someone from the workspace who is on a call. */
export type CallParticipantSummary = {
  userId: string;
  name: string;
};

/** One call as every workspace-side surface renders it. */
export type CallView = {
  callId: string;
  leadId: string;
  kind: CallKind;
  status: CallStatus;
  scheduledAt: Date;
  durationMinutes: number;
  meetingUrl: string;
  summary: string | null;
  /** Cal.com-sourced calls are read-only here: the next delivery would win. */
  bookingSource: CallBookingSource;
  participants: CallParticipantSummary[];
  /** Null once whoever scheduled it has left the workspace. */
  scheduledByName: string | null;
};

/** One row of the workspace-wide calls list, which spans pipelines. */
export type WorkspaceCallRow = {
  call: CallView;
  candidateName: string;
  pipelineName: string;
};

// Built by its own service with an allowlisted column set: everything absent
// here — the summary, the participants, the stage, the notes — is private to
// the workspace, and a candidate is told only what they need to show up.
/** One call as the candidate sees it, and nothing more. */
export type CandidateCallView = {
  callId: string;
  organizationName: string;
  kind: CallKind;
  scheduledAt: Date;
  durationMinutes: number;
  meetingUrl: string;
};

/** The candidate's calls, split by whether they have happened yet. */
export type CandidateCallGroups = {
  upcoming: CandidateCallView[];
  past: CandidateCallView[];
};
