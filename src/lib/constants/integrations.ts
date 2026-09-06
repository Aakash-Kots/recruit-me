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

/** Attempts a Cal.com delivery is processed with before it is marked failed. */
export const CAL_WEBHOOK_PROCESS_RETRIES = 3;

/** Display copy for where a workspace's connection stands. */
export const INTEGRATION_STATUS_LABELS: Record<IntegrationStatus, string> = {
  [IntegrationStatus.PendingVerification]: "Needs verifying",
  [IntegrationStatus.Active]: "Connected",
  [IntegrationStatus.InvalidCredentials]: "Key rejected",
  [IntegrationStatus.Disabled]: "Disabled",
};
