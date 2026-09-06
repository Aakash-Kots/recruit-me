import {
  BOOKING_INVITE_TOKEN_MIN_LENGTH,
  BOOKING_INVITE_TOKEN_PREFIX,
  BOOKING_REF_FIELD,
} from "@/lib/constants/integrations";
import type { CalBookingPayload } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A booking question answer arrives either bare or wrapped as { label, value }
// depending on the field type, and both mean the same thing.
/** Read one Cal.com answer, whichever of the two shapes it arrived in. */
function readAnswer(answer: unknown): string | null {
  if (typeof answer === "string") return answer;
  if (answer === null || typeof answer !== "object") return null;

  const value = (answer as { value?: unknown }).value;

  return typeof value === "string" ? value : null;
}

/** Whether a value is shaped like a token this platform minted. */
function isBookingToken(value: string | null): value is string {
  return (
    value !== null &&
    value.startsWith(BOOKING_INVITE_TOKEN_PREFIX) &&
    value.length >= BOOKING_INVITE_TOKEN_MIN_LENGTH
  );
}

// Metadata first because it needs no setup on the workspace's side, so where
// both carriers arrive the one that cannot be misconfigured wins.
/** Find the attribution token on a booking, or null if it carries none. */
export function extractBookingRef(booking: CalBookingPayload): string | null {
  const fromMetadata = readAnswer(booking.metadata?.[BOOKING_REF_FIELD]);
  if (isBookingToken(fromMetadata)) return fromMetadata;

  const fromResponses = readAnswer(booking.responses?.[BOOKING_REF_FIELD]);

  return isBookingToken(fromResponses) ? fromResponses : null;
}
