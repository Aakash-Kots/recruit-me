import type { CalBookingPayload } from "@/lib/schemas";
import type { BookingWindow } from "@/lib/types/integrations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// call.scheduledAt and call.durationMinutes are both not null, so a booking
// whose times cannot be read has to be rejected here rather than half-written.
/** Read a booking's start and length, or null if either time is unusable. */
export function toBookingWindow(
  booking: CalBookingPayload,
): BookingWindow | null {
  const startsAt = new Date(booking.startTime);
  const endsAt = new Date(booking.endTime);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    return null;
  }

  const durationMinutes = Math.round(
    (endsAt.getTime() - startsAt.getTime()) / 60_000,
  );

  return durationMinutes > 0 ? { startsAt, durationMinutes } : null;
}
