import { and, eq, isNull } from "drizzle-orm";
import { UnmatchedBookingNotFoundError } from "@/lib/errors/calls";
import { db, type DbOrTransaction } from "@/server/db/client";
import { calUnmatchedBooking } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DismissUnmatchedBookingInput = {
  organizationId: string;
  actorUserId: string;
  unmatchedBookingId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Dismissed rather than deleted, so a booking dismissed by mistake is still
// there to find, and the row's own purge is what eventually removes the email.
/** Take a booking off the unmatched queue without attaching it to anyone. */
export async function dismissUnmatchedBooking({
  organizationId,
  actorUserId,
  unmatchedBookingId,
  database = db,
}: DismissUnmatchedBookingInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const dismissed = await database
    .update(calUnmatchedBooking)
    .set({ dismissedAt: new Date(), resolvedByUserId: actorUserId })
    .where(
      and(
        eq(calUnmatchedBooking.id, unmatchedBookingId),
        eq(calUnmatchedBooking.organizationId, organizationId),
        isNull(calUnmatchedBooking.dismissedAt),
        isNull(calUnmatchedBooking.resolvedCallId),
      ),
    )
    .returning({ id: calUnmatchedBooking.id });
  if (dismissed.length === 0) throw new UnmatchedBookingNotFoundError();
}
