import { and, desc, eq, isNull } from "drizzle-orm";
import type { CallKind } from "@/lib/enums/calls";
import { CallStatus } from "@/lib/enums/calls";
import {
  CallLinkNotFoundError,
  UnmatchedBookingNotFoundError,
} from "@/lib/errors/calls";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import { calUnmatchedBooking, organizationCallLink } from "@/server/db/schema";
import { insertBookingCall } from "@/server/services/calls/helpers";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AttachUnmatchedBookingInput = {
  organizationId: string;
  actorUserId: string;
  unmatchedBookingId: string;
  /** Named by a person, never inferred from the attendee email. */
  leadId: string;
  kind: CallKind;
  database?: DbOrTransaction;
};

type ReadDefaultCallLinkUrlInput = {
  organizationId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The workspace's default meeting link, or a typed error when it has none. */
async function readDefaultCallLinkUrl({
  organizationId,
  database,
}: ReadDefaultCallLinkUrlInput): Promise<string> {
  const [link] = await database
    .select({ url: organizationCallLink.url })
    .from(organizationCallLink)
    .where(eq(organizationCallLink.organizationId, organizationId))
    .orderBy(desc(organizationCallLink.isDefault))
    .limit(1);
  if (!link) throw new CallLinkNotFoundError();

  return link.url;
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Writes through the same insert the webhook uses, so a call attached by hand
// is indistinguishable from one that attributed itself and later deliveries for
// the same booking find it by uid exactly as they would have.
/** Place a booking nothing could attribute onto the lead a member picked. */
export async function attachUnmatchedBooking({
  organizationId,
  actorUserId,
  unmatchedBookingId,
  leadId,
  kind,
  database = db,
}: AttachUnmatchedBookingInput): Promise<string> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  return database.transaction(async (transaction) => {
    const [row] = await transaction
      .select()
      .from(calUnmatchedBooking)
      .where(
        and(
          eq(calUnmatchedBooking.id, unmatchedBookingId),
          eq(calUnmatchedBooking.organizationId, organizationId),
          isNull(calUnmatchedBooking.dismissedAt),
          isNull(calUnmatchedBooking.resolvedCallId),
        ),
      )
      .limit(1);
    if (!row) throw new UnmatchedBookingNotFoundError();

    const lead = await findLeadForOrganization({
      organizationId,
      leadId,
      database: transaction,
    });
    if (!lead) throw new LeadNotFoundError();

    // call.meetingUrl is not null and a phone booking carries no URL, so the
    // workspace's default link is the floor here the way an invite's is there.
    const meetingUrl = row.meetingUrl ?? (await readDefaultCallLinkUrl({
      organizationId,
      database: transaction,
    }));

    const callId = await insertBookingCall({
      organizationId,
      leadId,
      kind,
      status: CallStatus.Scheduled,
      scheduledAt: row.startsAt,
      durationMinutes: row.durationMinutes,
      meetingUrl,
      bookingInviteId: null,
      externalBookingUid: row.externalBookingUid,
      bookedAt: row.receivedAt,
      cancelledAt: null,
      rescheduledFromCallId: null,
      lastSyncedAt: row.receivedAt,
      hostUserId: actorUserId,
      database: transaction,
    });

    await transaction
      .update(calUnmatchedBooking)
      .set({ resolvedCallId: callId, resolvedByUserId: actorUserId })
      .where(eq(calUnmatchedBooking.id, row.id));

    return callId;
  });
}
