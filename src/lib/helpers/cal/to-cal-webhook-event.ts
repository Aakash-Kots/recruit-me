import { CalWebhookEvent } from "@/lib/enums/cal";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Returns null rather than defaulting, unlike the parsers for our own columns:
// a trigger Cal.com adds later must be ignored, never mistaken for a booking.
/** Read a Cal.com trigger name as the enum, or null if it is not one we act on. */
export function toCalWebhookEvent(value: string): CalWebhookEvent | null {
  return (
    Object.values(CalWebhookEvent).find((entry) => entry === value) ?? null
  );
}
