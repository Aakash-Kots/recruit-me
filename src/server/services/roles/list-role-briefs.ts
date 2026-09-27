import type { RoleBriefs } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { readRoleBriefs } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListRoleBriefsInput = {
  organizationId: string;
  actorUserId: string;
  roleIds: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every asked-for role gets an entry, empty when it gives out no briefs, so a
// caller can map its roles straight onto the result.
/** The briefs each role gives out, in each role's order, whatever their status. */
export async function listRoleBriefs({
  organizationId,
  actorUserId,
  roleIds,
  database = dbRead,
}: ListRoleBriefsInput): Promise<RoleBriefs[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await readRoleBriefs({ organizationId, roleIds, database });
  const briefsByRoleId = Map.groupBy(rows, (row) => row.roleId);

  return [...new Set(roleIds)].map((roleId) => ({
    roleId,
    briefs: (briefsByRoleId.get(roleId) ?? []).map((row) => row.brief),
  }));
}
