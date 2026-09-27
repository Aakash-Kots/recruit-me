import { and, asc, eq, isNull } from "drizzle-orm";
import type { BriefRoleAssessment } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief, role, roleAssessment } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { toRoleAssessmentSummary } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListBriefRolesInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The roles giving out one brief today, by name, with how each gives it out. */
export async function listBriefRoles({
  organizationId,
  actorUserId,
  briefId,
  database = dbRead,
}: ListBriefRolesInput): Promise<BriefRoleAssessment[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select({ row: roleAssessment, brief: assessmentBrief, roleName: role.name })
    .from(roleAssessment)
    .innerJoin(assessmentBrief, eq(assessmentBrief.id, roleAssessment.briefId))
    .innerJoin(role, eq(role.id, roleAssessment.roleId))
    .where(
      and(
        eq(roleAssessment.organizationId, organizationId),
        eq(roleAssessment.briefId, briefId),
        isNull(roleAssessment.archivedAt),
      ),
    )
    .orderBy(asc(role.name));

  return rows.map(({ row, brief, roleName }) => ({
    roleName,
    roleAssessment: toRoleAssessmentSummary({ row, brief }),
  }));
}
