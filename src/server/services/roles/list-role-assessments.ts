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
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every asked-for role gets an entry, empty when it hosts nothing, so a caller
// can map its roles straight onto the result.
/** The active assessments each role hosts, in each role's order, whatever their brief's status. */
export async function listRoleAssessments({
  organizationId,
  actorUserId,
  roleIds,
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
    includeArchived: false,
    database,
  });
  const byRoleId = Map.groupBy(rows, (row) => row.roleId);

  return [...new Set(roleIds)].map((roleId) => ({
    roleId,
    roleAssessments: byRoleId.get(roleId) ?? [],
  }));
}
