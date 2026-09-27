import { and, eq, isNull } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { normalizeRoleAssessmentSettings } from "@/lib/helpers/assessments/normalize-role-assessment-settings";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief, roleAssessment } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { toRoleAssessmentSummary } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateRoleAssessmentServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  settings: RoleAssessmentSettings;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Attempts pin their settings when sent, so this changes the next send only and
// never versions the brief. An archived one is read-only until re-added.
/** Replace how a role gives out one of its assessments. */
export async function updateRoleAssessment({
  organizationId,
  actorUserId,
  roleAssessmentId,
  settings,
  database = db,
}: UpdateRoleAssessmentServiceInput): Promise<RoleAssessmentSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const [row] = await transaction
      .update(roleAssessment)
      .set(normalizeRoleAssessmentSettings(settings))
      .where(
        and(
          eq(roleAssessment.id, roleAssessmentId),
          eq(roleAssessment.organizationId, organizationId),
          isNull(roleAssessment.archivedAt),
        ),
      )
      .returning();
    if (!row) throw new RoleAssessmentNotFoundError();

    const [brief] = await transaction
      .select()
      .from(assessmentBrief)
      .where(eq(assessmentBrief.id, row.briefId))
      .limit(1);
    if (!brief) throw new RoleAssessmentNotFoundError();

    return toRoleAssessmentSummary({ row, brief });
  });
}
