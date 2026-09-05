import { and, asc, eq, inArray } from "drizzle-orm";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { lead, pipeline, pipelineStage } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCandidateLeadsInput = {
  organizationId: string;
  actorUserId: string;
  candidateProfileIds: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One query for the whole page of results rather than one per card: the search
// stream asks this once and hands each frame its own slice.
/** Which of a workspace's pipelines these candidates are already leads in. */
export async function listCandidateLeads({
  organizationId,
  actorUserId,
  candidateProfileIds,
  database = dbRead,
}: ListCandidateLeadsInput): Promise<CandidateLeadSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });
  if (candidateProfileIds.length === 0) return [];

  const rows = await database
    .select({
      leadId: lead.id,
      candidateProfileId: lead.candidateProfileId,
      pipelineId: lead.pipelineId,
      pipelineName: pipeline.name,
      stageName: pipelineStage.name,
      status: lead.status,
    })
    .from(lead)
    .innerJoin(pipeline, eq(pipeline.id, lead.pipelineId))
    .innerJoin(pipelineStage, eq(pipelineStage.id, lead.currentStageId))
    .where(
      and(
        eq(lead.organizationId, organizationId),
        inArray(lead.candidateProfileId, candidateProfileIds),
      ),
    )
    .orderBy(asc(lead.createdAt));

  return rows.map((row) => ({ ...row, status: toLeadStatus(row.status) }));
}
