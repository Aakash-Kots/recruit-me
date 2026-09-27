import { eq } from "drizzle-orm";
import type { LeadStatus } from "@/lib/enums/leads";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lead } from "@/server/db/schema";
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

/** Record the decision on a lead, or reopen it. */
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

  const row = await findLeadForOrganization({ organizationId, leadId, database });
  if (!row) throw new LeadNotFoundError();
  if (row.status === status) return;

  await database.update(lead).set({ status }).where(eq(lead.id, leadId));
}
