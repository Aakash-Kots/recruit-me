import { and, desc, eq, inArray } from "drizzle-orm";
import { LEAD_TERMINAL_STATUSES } from "@/lib/constants/leads";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import type { ClosedLead, LeadCandidateSummary } from "@/lib/types/leads";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { lead, pipelineStage } from "@/server/db/schema";
import {
  findLatestTransitionsByLeadId,
  readLeadCandidateSummaries,
} from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { findPipelineForOrganization } from "@/server/services/pipelines/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadClosedLeadsInput = {
  organizationId: string;
  actorUserId: string;
  pipelineId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The leads of one pipeline that reached an outcome, most recent first. */
export async function loadClosedLeads({
  organizationId,
  actorUserId,
  pipelineId,
  database = dbRead,
}: LoadClosedLeadsInput): Promise<ClosedLead[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findPipelineForOrganization({
    organizationId,
    pipelineId,
    database,
  });
  if (!row) throw new PipelineNotFoundError();

  const rows = await database
    .select({
      leadId: lead.id,
      candidateProfileId: lead.candidateProfileId,
      status: lead.status,
      stageName: pipelineStage.name,
      createdAt: lead.createdAt,
    })
    .from(lead)
    .leftJoin(pipelineStage, eq(pipelineStage.id, lead.currentStageId))
    .where(
      and(
        eq(lead.pipelineId, pipelineId),
        inArray(lead.status, [...LEAD_TERMINAL_STATUSES]),
      ),
    )
    .orderBy(desc(lead.updatedAt));
  if (rows.length === 0) return [];

  const [candidates, closedAtByLeadId] = await Promise.all([
    readLeadCandidateSummaries({
      candidateProfileIds: rows.map((entry) => entry.candidateProfileId),
      database,
    }),
    findLatestTransitionsByLeadId({
      leadIds: rows.map((entry) => entry.leadId),
      database,
    }),
  ]);

  const candidateById = new Map<string, LeadCandidateSummary>(
    candidates.map((candidate) => [candidate.candidateProfileId, candidate]),
  );

  return rows.flatMap((entry): ClosedLead[] => {
    const candidate = candidateById.get(entry.candidateProfileId);
    if (!candidate) return [];

    return [
      {
        leadId: entry.leadId,
        candidate,
        status: toLeadStatus(entry.status),
        stageName: entry.stageName,
        // The transition that recorded the outcome, falling back to when the
        // lead was created for rows written before it had any history.
        closedAt: closedAtByLeadId.get(entry.leadId) ?? entry.createdAt,
      },
    ];
  });
}
