import { and, desc, eq, inArray } from "drizzle-orm";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import type { WorkspaceCandidate } from "@/lib/types/candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, lead, role, roleStage } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import {
  readNextScheduledCalls,
  readStageOrderByRole,
} from "@/server/services/candidates/helpers";
import { readLeadCandidateSummaries } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListWorkspaceCandidatesInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every lead, closed ones included, so the list can switch scope in the browser
// without a round trip. Imported profiles with no user are left out, as on every
// lead surface. Candidates come back with the most recently touched lead first.
/** Every person a workspace holds a lead on, with their leads, latest assessment and next call. */
export async function listWorkspaceCandidates({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListWorkspaceCandidatesInput): Promise<WorkspaceCandidate[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const leadRows = await database
    .select({
      leadId: lead.id,
      candidateProfileId: lead.candidateProfileId,
      roleId: lead.roleId,
      roleName: role.name,
      stageId: lead.currentStageId,
      stageName: roleStage.name,
      status: lead.status,
      updatedAt: lead.updatedAt,
    })
    .from(lead)
    .innerJoin(role, eq(role.id, lead.roleId))
    .innerJoin(roleStage, eq(roleStage.id, lead.currentStageId))
    .where(eq(lead.organizationId, organizationId))
    .orderBy(desc(lead.updatedAt));
  if (leadRows.length === 0) return [];

  const candidateProfileIds = [...new Set(leadRows.map((row) => row.candidateProfileId))];
  const roleIds = [...new Set(leadRows.map((row) => row.roleId))];

  const [stageIdsByRoleId, candidates, assessmentRows, callByCandidateId] =
    await Promise.all([
      readStageOrderByRole({ roleIds, database }),
      readLeadCandidateSummaries({ candidateProfileIds, database }),
      database
        .selectDistinctOn([assessment.candidateProfileId])
        .from(assessment)
        .where(
          and(
            eq(assessment.organizationId, organizationId),
            inArray(assessment.candidateProfileId, candidateProfileIds),
          ),
        )
        .orderBy(assessment.candidateProfileId, desc(assessment.updatedAt)),
      readNextScheduledCalls({
        organizationId,
        candidateProfileIds,
        now: new Date(),
        database,
      }),
    ]);
  const assessmentSummaries = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });

  const leadRowsByCandidateId = Map.groupBy(leadRows, (row) => row.candidateProfileId);
  const candidateById = new Map(
    candidates.map((candidate) => [candidate.candidateProfileId, candidate] as const),
  );
  // Summaries come back in row order, so each pairs with the row it was read from.
  const assessmentByCandidateId = new Map(
    assessmentRows.flatMap((row, index) => {
      const summary = assessmentSummaries[index];
      return summary === undefined ? [] : [[row.candidateProfileId, summary] as const];
    }),
  );

  return candidateProfileIds.flatMap((candidateProfileId) => {
    const candidate = candidateById.get(candidateProfileId);
    if (candidate === undefined) return [];

    const leads = (leadRowsByCandidateId.get(candidateProfileId) ?? []).map((row) => {
      const stageIds = stageIdsByRoleId.get(row.roleId) ?? [];
      return {
        leadId: row.leadId,
        roleId: row.roleId,
        roleName: row.roleName,
        stageName: row.stageName,
        stageIndex: stageIds.indexOf(row.stageId) + 1,
        stageCount: stageIds.length,
        status: toLeadStatus(row.status),
        updatedAt: row.updatedAt,
      };
    });

    return [
      {
        candidate,
        leads,
        latestAssessment: assessmentByCandidateId.get(candidateProfileId) ?? null,
        nextCall: callByCandidateId.get(candidateProfileId) ?? null,
      },
    ];
  });
}
