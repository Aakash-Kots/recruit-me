import type {
  CalUnmatchedReason,
  CallBookingInviteStatus,
  CallKind,
} from "@/lib/enums/calls";
import type {
  IntegrationProvider,
  IntegrationStatus,
} from "@/lib/enums/integrations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Has no credential field at all, sealed or otherwise. The type is the
// enforcement: there is no shape a read could return a key in.
/** What the settings panel is allowed to know about a connection. */
export type IntegrationSummary = {
  integrationId: string;
  provider: IntegrationProvider;
  status: IntegrationStatus;
  /** Where this workspace's provider posts, for the operator to copy in. */
  webhookUrl: string;
  externalAccountLabel: string | null;
  lastVerifiedAt: Date | null;
  connectedAt: Date;
};

/** One minted booking link as the lead page renders it. */
export type BookingInviteSummary = {
  bookingInviteId: string;
  status: CallBookingInviteStatus;
  kind: CallKind;
  bookingUrl: string;
  bookingCount: number;
  expiresAt: Date;
  createdAt: Date;
};

/** A booking that arrived verified but named no lead. */
export type UnmatchedBookingRow = {
  unmatchedBookingId: string;
  externalBookingUid: string;
  unmatchedReason: CalUnmatchedReason;
  attendeeName: string | null;
  attendeeEmail: string | null;
  startsAt: Date;
  durationMinutes: number;
  meetingUrl: string | null;
  receivedAt: Date;
  /** Ranked by email only, and never acted on without a member picking it. */
  suggestedLead: UnmatchedBookingLeadSuggestion | null;
};

/** A lead an unmatched booking might belong to, offered rather than applied. */
export type UnmatchedBookingLeadSuggestion = {
  leadId: string;
  candidateName: string;
  pipelineName: string;
};

/** What ingesting one booking decided, for the worker to report. */
export type IngestBookingResult = {
  callId: string | null;
  unmatchedBookingId: string | null;
  /** False when the delivery was older than what the row already knew. */
  applied: boolean;
};
