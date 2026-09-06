import { eq } from "drizzle-orm";
import { CALL_OUTCOME_STATUSES } from "@/lib/constants/calls";
import { CallStatus } from "@/lib/enums/calls";
import { CallNotFoundError, CallNotScheduledError } from "@/lib/errors/calls";
import { db, type DbOrTransaction } from "@/server/db/client";
import { call } from "@/server/db/schema";
import { findCallForOrganization } from "@/server/services/calls/helpers";
import { moveLead } from "@/server/services/leads/move-lead";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompleteCallInput = {
  organizationId: string;
  actorUserId: string;
  callId: string;
  /** Completed, or a no-show: both are outcomes recorded after the fact. */
  status: (typeof CALL_OUTCOME_STATUSES)[number];
  summary: string | null;
  /** Null when the conversation decided nothing about where the lead stands. */
  toStageId: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The usual outcome of a call is a decision about the lead, so the two are one
// action rather than two the user has to remember to pair.
/** Record how a call went and, when it decided one, where it moved the lead. */
export async function completeCall({
  organizationId,
  actorUserId,
  callId,
  status,
  summary,
  toStageId,
  database = db,
}: CompleteCallInput): Promise<void> {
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

    await transaction
      .update(call)
      .set({ status, summary })
      .where(eq(call.id, callId));

    // A nested transaction on this driver is a SAVEPOINT, so a refused move
    // takes the summary down with it rather than leaving the two disagreeing.
    if (toStageId !== null) {
      await moveLead({
        organizationId,
        actorUserId,
        leadId: row.leadId,
        toStageId,
        database: transaction,
      });
    }
  });
}
