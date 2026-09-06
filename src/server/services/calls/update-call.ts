import { eq } from "drizzle-orm";
import { CallBookingSource, CallStatus, type CallKind } from "@/lib/enums/calls";
import {
  CallManagedExternallyError,
  CallNotFoundError,
  CallNotScheduledError,
} from "@/lib/errors/calls";
import { db, type DbOrTransaction } from "@/server/db/client";
import { call, callParticipant } from "@/server/db/schema";
import {
  assertParticipantsAreMembers,
  findCallForOrganization,
  resolveMeetingUrl,
} from "@/server/services/calls/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateCallInput = {
  organizationId: string;
  actorUserId: string;
  callId: string;
  kind: CallKind;
  scheduledAt: Date;
  durationMinutes: number;
  /** Null when the URL was pasted in rather than picked from the saved links. */
  callLinkId: string | null;
  /** Null when a saved link was picked instead. */
  meetingUrl: string | null;
  participantUserIds: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only a call that is still ahead and booked here can be rewritten: a completed
// one is a record of what happened, and a Cal.com one is moved in Cal.com.
/** Reschedule a booked call, re-point its link, or change who is on it. */
export async function updateCall({
  organizationId,
  actorUserId,
  callId,
  kind,
  scheduledAt,
  durationMinutes,
  callLinkId,
  meetingUrl,
  participantUserIds,
  database = db,
}: UpdateCallInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  await database.transaction(async (transaction) => {
    const row = await findCallForOrganization({
      organizationId,
      callId,
      database: transaction,
    });
    if (!row) throw new CallNotFoundError();
    if (row.status !== CallStatus.Scheduled) throw new CallNotScheduledError();
    // Cal.com owns the time and the link on a booked call, and the next
    // delivery would overwrite an edit made here, so the member would watch
    // their own change snap back rather than being told it did not take.
    if (row.bookingSource === CallBookingSource.CalCom) {
      throw new CallManagedExternallyError();
    }

    const url = await resolveMeetingUrl({
      organizationId,
      callLinkId,
      meetingUrl,
      database: transaction,
    });

    // Unlike booking, the editor is not added to the crew: the form arrives
    // holding whoever was already on the call, and somebody fixing a time is
    // not thereby attending.
    const userIds = [...new Set(participantUserIds)];
    await assertParticipantsAreMembers({
      organizationId,
      userIds,
      database: transaction,
    });

    await transaction
      .update(call)
      .set({ kind, scheduledAt, durationMinutes, meetingUrl: url })
      .where(eq(call.id, callId));

    // Replaced wholesale rather than diffed: the form submits the crew it
    // wants, and a two-row rewrite is cheaper than working out the delta.
    await transaction
      .delete(callParticipant)
      .where(eq(callParticipant.callId, callId));
    await transaction
      .insert(callParticipant)
      .values(userIds.map((userId) => ({ callId, userId })));
  });
}
