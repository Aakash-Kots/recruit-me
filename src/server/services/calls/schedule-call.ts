import type { CallKind } from "@/lib/enums/calls";
import { CallWriteError } from "@/lib/errors/calls";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import { call, callParticipant } from "@/server/db/schema";
import {
  assertParticipantsAreMembers,
  resolveMeetingUrl,
} from "@/server/services/calls/helpers";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScheduleCallInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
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

// This is the first thing a candidate ever learns about a workspace, because
// it is the first thing they need something from us for: the link.
/** Book a call against a lead, and record who from the workspace is on it. */
export async function scheduleCall({
  organizationId,
  actorUserId,
  leadId,
  kind,
  scheduledAt,
  durationMinutes,
  callLinkId,
  meetingUrl,
  participantUserIds,
  database = db,
}: ScheduleCallInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  await database.transaction(async (transaction) => {
    const lead = await findLeadForOrganization({
      organizationId,
      leadId,
      database: transaction,
    });
    if (!lead) throw new LeadNotFoundError();

    const url = await resolveMeetingUrl({
      organizationId,
      callLinkId,
      meetingUrl,
      database: transaction,
    });

    // Whoever books the call is on it, so the crew is never empty and the
    // candidate is never sent a link nobody in the workspace is holding.
    const userIds = [...new Set([actorUserId, ...participantUserIds])];
    await assertParticipantsAreMembers({
      organizationId,
      userIds,
      database: transaction,
    });

    const [created] = await transaction
      .insert(call)
      .values({
        organizationId,
        leadId,
        kind,
        scheduledAt,
        durationMinutes,
        meetingUrl: url,
        createdByUserId: actorUserId,
      })
      .returning({ id: call.id });
    if (!created) throw new CallWriteError();

    await transaction
      .insert(callParticipant)
      .values(userIds.map((userId) => ({ callId: created.id, userId })));
  });
}
