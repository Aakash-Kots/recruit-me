import { and, desc, eq, inArray } from "drizzle-orm";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { toRoleCandidateStatus } from "@/lib/helpers/role-candidates/to-role-candidate-status";
import type { WorkspaceCandidate } from "@/lib/types/candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, roleCandidate, role } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { readRoleCandidatePeople } from "@/server/services/role-candidates/helpers";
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

// Every role candidate, closed ones included, so the list can switch scope in the browser
// without a round trip. Imported profiles with no user are left out, as on every
// role candidate surface. Candidates come back with the most recently touched role candidate first.
/** Every person a workspace holds a role candidate on, with their role candidates and latest assessments. */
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

  const roleCandidateRows = await database
    .select({
      roleCandidateId: roleCandidate.id,
      candidateProfileId: roleCandidate.candidateProfileId,
      roleId: roleCandidate.roleId,
      roleName: role.name,
      status: roleCandidate.status,
      updatedAt: roleCandidate.updatedAt,
    })
    .from(roleCandidate)
    .innerJoin(role, eq(role.id, roleCandidate.roleId))
    .where(eq(roleCandidate.organizationId, organizationId))
    .orderBy(desc(roleCandidate.updatedAt));
  if (roleCandidateRows.length === 0) return [];

  const candidateProfileIds = [...new Set(roleCandidateRows.map((row) => row.candidateProfileId))];
  const roleCandidateIds = roleCandidateRows.map((row) => row.roleCandidateId);

  const [candidates, assessmentRows, roleCandidateAssessmentRows] =
    await Promise.all([
      readRoleCandidatePeople({ candidateProfileIds, database }),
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
      database
        .selectDistinctOn([assessment.roleCandidateId], {
          roleCandidateId: assessment.roleCandidateId,
          status: assessment.status,
        })
        .from(assessment)
        .where(inArray(assessment.roleCandidateId, roleCandidateIds))
        .orderBy(assessment.roleCandidateId, desc(assessment.updatedAt)),
    ]);
  const assessmentSummaries = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });

  const latestAssessmentStatusByRoleCandidateId = new Map(
    roleCandidateAssessmentRows.map((row) => [row.roleCandidateId, toAssessmentStatus(row.status)] as const),
  );
  const roleCandidateRowsByCandidateId = Map.groupBy(roleCandidateRows, (row) => row.candidateProfileId);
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

    const roleCandidates = (roleCandidateRowsByCandidateId.get(candidateProfileId) ?? []).map((row) => ({
      roleCandidateId: row.roleCandidateId,
      roleId: row.roleId,
      roleName: row.roleName,
      status: toRoleCandidateStatus(row.status),
      latestAssessmentStatus: latestAssessmentStatusByRoleCandidateId.get(row.roleCandidateId) ?? null,
      updatedAt: row.updatedAt,
    }));

    return [
      {
        candidate,
        roleCandidates,
        latestAssessment: assessmentByCandidateId.get(candidateProfileId) ?? null,
      },
    ];
  });
}
