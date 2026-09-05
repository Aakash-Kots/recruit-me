import { and, eq } from "drizzle-orm";
import { LeadStatus } from "@/lib/enums/leads";
import { LeadNotActiveError, LeadNotFoundError } from "@/lib/errors/leads";
import { PipelineStageNotFoundError } from "@/lib/errors/pipelines";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lead, leadStageTransition, pipelineStage } from "@/server/db/schema";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MoveLeadServiceInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  toStageId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Move an active lead to another stage of its own pipeline, recording the hop. */
export async function moveLead({
  organizationId,
  actorUserId,
  leadId,
  toStageId,
  database = db,
}: MoveLeadServiceInput): Promise<void> {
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
    if (row.status !== LeadStatus.Active) throw new LeadNotActiveError();
    if (row.currentStageId === toStageId) return;

    const [target] = await transaction
      .select({ id: pipelineStage.id })
      .from(pipelineStage)
      .where(
        and(
          eq(pipelineStage.id, toStageId),
          eq(pipelineStage.pipelineId, row.pipelineId),
        ),
      )
      .limit(1);
    if (!target) throw new PipelineStageNotFoundError();

    await transaction
      .update(lead)
      .set({ currentStageId: toStageId })
      .where(eq(lead.id, leadId));

    await transaction.insert(leadStageTransition).values({
      leadId,
      fromStageId: row.currentStageId,
      toStageId,
      leadStatus: LeadStatus.Active,
      movedByUserId: actorUserId,
    });
  });
}
