import { eq } from "drizzle-orm";
import type { LeadStatus } from "@/lib/enums/leads";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lead, leadStageTransition } from "@/server/db/schema";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetLeadStatusServiceInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  status: LeadStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// An outcome is a status rather than a column, so hiring somebody records what
// happened without moving them out of the stage it happened in.
/** Record a lead's outcome, or reopen it, leaving it where it stands. */
export async function setLeadStatus({
  organizationId,
  actorUserId,
  leadId,
  status,
  database = db,
}: SetLeadStatusServiceInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  await database.transaction(async (transaction) => {
    const row = await findLeadForOrganization({
      organizationId,
      leadId,
      database: transaction,
    });
    if (!row) throw new LeadNotFoundError();
    if (row.status === status) return;

    await transaction.update(lead).set({ status }).where(eq(lead.id, leadId));

    await transaction.insert(leadStageTransition).values({
      leadId,
      fromStageId: row.currentStageId,
      toStageId: row.currentStageId,
      leadStatus: status,
      movedByUserId: actorUserId,
    });
  });
}
