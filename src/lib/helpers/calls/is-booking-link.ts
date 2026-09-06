import { CALL_BOOKING_LINK_KINDS } from "@/lib/constants/calls";
import type { CallLinkKind } from "@/lib/enums/calls";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Cosmetic: it only changes what the schedule form says. Booking ingestion
// keys off a workspace's connected integration, never off this.
/** Whether a saved link is a booking page rather than a room to walk into. */
export function isBookingLink(kind: CallLinkKind): boolean {
  return CALL_BOOKING_LINK_KINDS.includes(kind);
}
