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
  /** The path segment this workspace's provider posts to; the URL is built from it. */
  endpointToken: string;
  externalAccountLabel: string | null;
  lastVerifiedAt: Date | null;
  /** Null when the webhook was never provisioned, which is the manual-setup state. */
  webhookProvisionedAt: Date | null;
  connectedAt: Date;
};

// The signing secret is minted here rather than in Cal.com because the ingress
// has to know it before the first delivery, and Cal.com will not tell us one.
// The secret is still returned because a key too narrow to manage webhooks
// leaves the operator to paste it into Cal.com's form by hand.
/** What connecting hands back, including the secret shown exactly once. */
export type ConnectIntegrationResult = {
  integration: IntegrationSummary;
  /** Paste-once value; nothing can read it back, only replace it. */
  webhookSigningSecret: string;
  /** False when the key could not manage webhooks, so the panel shows the manual checklist. */
  wasProvisioned: boolean;
};

// The new secret is deliberately absent: on a provisioned connection nobody
// ever needs to see it, and a shape without a field for it cannot leak one.
/** What a rotation tells the panel, which is only when the old secret stops working. */
export type RotateWebhookSecretResult = {
  previousSecretExpiresAt: Date;
};

/** One bookable Cal.com link, as the call-link picker offers it. */
export type CalEventTypeOption = {
  title: string;
  bookingUrl: string;
  durationMinutes: number | null;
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

/** When a booking starts and how long it runs, read off its two timestamps. */
export type BookingWindow = {
  startsAt: Date;
  durationMinutes: number;
};

/** Where one saved link stands on proving it carries the booking question. */
export type CallLinkVerification = {
  callLinkId: string;
  /** Book this once to prove the round trip; it produces no call. */
  verificationUrl: string;
  /** Null until a booking has come back carrying the link's own token. */
  verifiedAt: Date | null;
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
