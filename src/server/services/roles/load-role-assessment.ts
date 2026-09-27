import { and, eq } from "drizzle-orm";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import type { RoleAssessmentDetail } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { role, roleAssessment } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { toRoleAssessmentSummary } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRoleAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Member-level, not manager-level: issuing reads one, and the page that edits
// it does its own role check.
/** One role assessment of a workspace, with its body and its role's name. */
export async function loadRoleAssessment({
  organizationId,
  actorUserId,
  roleAssessmentId,
  database = dbRead,
}: LoadRoleAssessmentInput): Promise<RoleAssessmentDetail> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [found] = await database
    .select({ row: roleAssessment, roleName: role.name })
    .from(roleAssessment)
    .innerJoin(role, eq(role.id, roleAssessment.roleId))
    .where(
      and(
        eq(roleAssessment.id, roleAssessmentId),
        eq(roleAssessment.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (!found) throw new RoleAssessmentNotFoundError();

  return {
    roleAssessment: toRoleAssessmentSummary(found.row),
    roleName: found.roleName,
    body: found.row.body,
  };
}
