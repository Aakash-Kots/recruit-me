import { eq } from "drizzle-orm";
import { CallStatus } from "@/lib/enums/calls";
import { CallNotFoundError, CallNotScheduledError } from "@/lib/errors/calls";
import { db, type DbOrTransaction } from "@/server/db/client";
import { call } from "@/server/db/schema";
import { findCallForOrganization } from "@/server/services/calls/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CancelCallInput = {
  organizationId: string;
  actorUserId: string;
  callId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The row stays: a call that was called off is part of what happened on this
// lead, and it only has to leave the candidate's list, not the workspace's.
/** Call off a booked call, leaving it on the lead's timeline as cancelled. */
export async function cancelCall({
  organizationId,
  actorUserId,
  callId,
  database = db,
}: CancelCallInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findCallForOrganization({
    organizationId,
    callId,
    database,
  });
  if (!row) throw new CallNotFoundError();
  if (row.status !== CallStatus.Scheduled) throw new CallNotScheduledError();

  await database
    .update(call)
    .set({ status: CallStatus.Cancelled })
    .where(eq(call.id, callId));
}
