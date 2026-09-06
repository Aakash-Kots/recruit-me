import {
  type CalBookingPayload,
  calBookingPayloadSchema,
  type CalWebhookEnvelope,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// MEETING_ENDED and MEETING_STARTED put the booking fields at the top level
// with no nested payload, so the location is discovered rather than assumed.
/** Pull the booking out of either Cal.com envelope shape, or null if absent. */
export function readCalBooking(
  envelope: CalWebhookEnvelope,
): CalBookingPayload | null {
  const source = envelope.payload ?? envelope;
  const parsed = calBookingPayloadSchema.safeParse(source);

  return parsed.success ? parsed.data : null;
}
