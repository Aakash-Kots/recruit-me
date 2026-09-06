import { CalWebhookEvent } from "@/lib/enums/cal";
import {
  CalUnmatchedReason,
  CallBookingInviteStatus,
} from "@/lib/enums/calls";
import { IntegrationStatus } from "@/lib/enums/integrations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Prefixed so the extractor can reject a stray booking-question answer without
// a database read, and so the value is recognisable in Cal.com's own UI.
/** What every minted booking token starts with. */
export const BOOKING_INVITE_TOKEN_PREFIX = "rm_";

/** Shortest a value can be and still be a plausible booking token. */
export const BOOKING_INVITE_TOKEN_MIN_LENGTH = 8;

// The hidden question's identifier in Cal.com and the metadata key, kept the
// same so one name covers both carriers and neither can be changed alone.
/** The field name the booking token travels under, in both carriers. */
export const BOOKING_REF_FIELD = "recruitMeRef";

// Long enough that a candidate who reads email weekly still books, short enough
// that a link forwarded onward stops working before the role is filled.
/** How long a minted booking link stays usable, in days. */
export const BOOKING_INVITE_TTL_DAYS = 30;

// More than one because a candidate who cancels and rebooks is the normal case;
// a reschedule reuses the original booking rather than spending another.
/** Most bookings one link may produce before it stops attributing. */
export const BOOKING_INVITE_MAX_BOOKINGS = 5;

// Mounted on the Hono server rather than the web app: webhooks are exactly the
// non-web client that server exists for.
/** Where Cal.com's per-workspace ingress is mounted, without its token. */
export const CAL_WEBHOOK_PATH = "/api/webhooks/cal";

// 32 bytes because the signature is HMAC-SHA256: a shorter secret weakens it
// and a longer one is folded down to this anyway.
/** How much entropy a minted webhook signing secret carries, in bytes. */
export const WEBHOOK_SIGNING_SECRET_BYTES = 32;

// A PATCH is not atomic with deliveries already in flight and Cal.com never
// redelivers, so a booking signed with the outgoing secret between the write
// and the read would otherwise be lost for good.
/** How long a replaced signing secret keeps verifying deliveries, in hours. */
export const WEBHOOK_SECRET_ROTATION_WINDOW_HOURS = 24;

/** Attempts a Cal.com delivery is processed with before it is marked failed. */
export const CAL_WEBHOOK_PROCESS_RETRIES = 3;

/** Display copy for where a workspace's connection stands. */
export const INTEGRATION_STATUS_LABELS: Record<IntegrationStatus, string> = {
  [IntegrationStatus.PendingVerification]: "Needs verifying",
  [IntegrationStatus.Active]: "Connected",
  [IntegrationStatus.InvalidCredentials]: "Key rejected",
  [IntegrationStatus.Disabled]: "Disabled",
};

// BOOKING_REQUESTED is deliberately absent: a confirmation-required event type
// emits it before anybody has agreed to meet, and it is not yet a call.
/** The triggers the setup checklist tells a workspace to subscribe to. */
export const CAL_SUBSCRIBED_WEBHOOK_EVENTS: readonly CalWebhookEvent[] = [
  CalWebhookEvent.BookingCreated,
  CalWebhookEvent.BookingRescheduled,
  CalWebhookEvent.BookingCancelled,
  CalWebhookEvent.BookingRejected,
  CalWebhookEvent.MeetingEnded,
];

/** Display copy for where a minted booking link stands. */
export const BOOKING_INVITE_STATUS_LABELS: Record<
  CallBookingInviteStatus,
  string
> = {
  [CallBookingInviteStatus.Active]: "Active",
  [CallBookingInviteStatus.Revoked]: "Revoked",
  [CallBookingInviteStatus.Expired]: "Expired",
};

// Phrased as what a member should do about it rather than as the enum value:
// the queue is read by whoever has to decide where the booking belongs.
/** Display copy for why a booking could not be attributed. */
export const UNMATCHED_REASON_LABELS: Record<CalUnmatchedReason, string> = {
  [CalUnmatchedReason.RefMissing]: "Booked on a raw link",
  [CalUnmatchedReason.RefUnknown]: "Link no longer recognised",
  [CalUnmatchedReason.InviteRevoked]: "Link was revoked",
  [CalUnmatchedReason.LeadDeleted]: "Lead is gone",
};
