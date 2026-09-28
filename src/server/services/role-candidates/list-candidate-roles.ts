import { and, asc, eq, inArray } from "drizzle-orm";
import { toRoleCandidateStatus } from "@/lib/helpers/role-candidates/to-role-candidate-status";
import type { CandidateRoleSummary } from "@/lib/types/role-candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { roleCandidate, role } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCandidateRolesInput = {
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
/** Which of a workspace's roles these candidates are already role candidates in. */
export async function listCandidateRoles({
  organizationId,
  actorUserId,
  candidateProfileIds,
  database = dbRead,
}: ListCandidateRolesInput): Promise<CandidateRoleSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });
  if (candidateProfileIds.length === 0) return [];

  const rows = await database
    .select({
      roleCandidateId: roleCandidate.id,
      candidateProfileId: roleCandidate.candidateProfileId,
      roleId: roleCandidate.roleId,
      roleName: role.name,
      status: roleCandidate.status,
    })
    .from(roleCandidate)
    .innerJoin(role, eq(role.id, roleCandidate.roleId))
    .where(
      and(
        eq(roleCandidate.organizationId, organizationId),
        inArray(roleCandidate.candidateProfileId, candidateProfileIds),
      ),
    )
    .orderBy(asc(roleCandidate.createdAt));

  return rows.map((row) => ({ ...row, status: toRoleCandidateStatus(row.status) }));
}
