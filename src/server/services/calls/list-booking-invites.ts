import { and, desc, eq } from "drizzle-orm";
import { toBookingInviteStatus } from "@/lib/helpers/cal/to-booking-invite-status";
import { toCallKind } from "@/lib/helpers/calls/to-call-kind";
import type { BookingInviteSummary } from "@/lib/types/integrations";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { callBookingInvite } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListBookingInvitesInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Status is derived at read time rather than stored, and there is deliberately
// no "booked": a spent link still has to resolve so a later reschedule lands.
/** Every booking link minted for one lead, newest first. */
export async function listBookingInvites({
  organizationId,
  actorUserId,
  leadId,
  database = dbRead,
}: ListBookingInvitesInput): Promise<BookingInviteSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select()
    .from(callBookingInvite)
    .where(
      and(
        eq(callBookingInvite.organizationId, organizationId),
        eq(callBookingInvite.leadId, leadId),
      ),
    )
    .orderBy(desc(callBookingInvite.createdAt));

  const now = new Date();

  return rows.map((row) => ({
    bookingInviteId: row.id,
    status: toBookingInviteStatus({
      revokedAt: row.revokedAt,
      expiresAt: row.expiresAt,
      bookingCount: row.bookingCount,
      now,
    }),
    kind: toCallKind(row.kind),
    bookingUrl: row.bookingUrl,
    bookingCount: row.bookingCount,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  }));
}
