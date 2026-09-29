import type { RoleAssessments } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { readRoleAssessments } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListRoleAssessmentsInput = {
  organizationId: string;
  actorUserId: string;
  roleIds: string[];
  /** Archived role assessments too, after the others; off by default. */
  includeArchived?: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every asked-for role gets an entry, empty when it hosts nothing, so a caller
// can map its roles straight onto the result.
/** The assessments each role hosts, in each role's order, drafts included and archived ones only on request. */
export async function listRoleAssessments({
  organizationId,
  actorUserId,
  roleIds,
  includeArchived = false,
  database = dbRead,
}: ListRoleAssessmentsInput): Promise<RoleAssessments[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await readRoleAssessments({
    organizationId,
    roleIds,
    includeArchived,
    database,
  });
  const byRoleId = Map.groupBy(rows, (row) => row.roleId);

  return [...new Set(roleIds)].map((roleId) => ({
    roleId,
    roleAssessments: byRoleId.get(roleId) ?? [],
  }));
}
