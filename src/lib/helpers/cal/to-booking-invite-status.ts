import { BOOKING_INVITE_MAX_BOOKINGS } from "@/lib/constants/integrations";
import { CallBookingInviteStatus } from "@/lib/enums/calls";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToBookingInviteStatusInput = {
  revokedAt: Date | null;
  expiresAt: Date;
  bookingCount: number;
  /** Passed in rather than read, so a page renders the same twice. */
  now: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Derived rather than stored, and there is deliberately no `booked`: a booked
// invite has to keep resolving so a later reschedule still lands on its lead.
/** Work out whether a minted link will still attribute a booking. */
export function toBookingInviteStatus({
  revokedAt,
  expiresAt,
  bookingCount,
  now,
}: ToBookingInviteStatusInput): CallBookingInviteStatus {
  if (revokedAt !== null) return CallBookingInviteStatus.Revoked;

  // Spent and lapsed are one state to a reader: the link no longer works, and
  // the remedy for both is minting another.
  const isSpent = bookingCount >= BOOKING_INVITE_MAX_BOOKINGS;

  return expiresAt.getTime() <= now.getTime() || isSpent
    ? CallBookingInviteStatus.Expired
    : CallBookingInviteStatus.Active;
}
