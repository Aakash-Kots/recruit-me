import { and, eq, isNull } from "drizzle-orm";
import { BookingInviteNotFoundError } from "@/lib/errors/calls";
import { db, type DbOrTransaction } from "@/server/db/client";
import { callBookingInvite } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevokeBookingInviteInput = {
  organizationId: string;
  actorUserId: string;
  bookingInviteId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Calls the link already produced are untouched: revoking stops the link
// attributing anything new, it does not undo what a candidate already booked.
/** Stop a minted booking link resolving to its lead. */
export async function revokeBookingInvite({
  organizationId,
  actorUserId,
  bookingInviteId,
  database = db,
}: RevokeBookingInviteInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const revoked = await database
    .update(callBookingInvite)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(callBookingInvite.id, bookingInviteId),
        eq(callBookingInvite.organizationId, organizationId),
        isNull(callBookingInvite.revokedAt),
      ),
    )
    .returning({ id: callBookingInvite.id });
  if (revoked.length === 0) throw new BookingInviteNotFoundError();
}
