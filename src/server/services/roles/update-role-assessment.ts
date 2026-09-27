import { and, eq, ne } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { normalizeRoleAssessmentSettings } from "@/lib/helpers/assessments/normalize-role-assessment-settings";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment } from "@/server/db/schema";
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
// never bumps the version. An archived one is read-only until restored.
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

  const [row] = await database
    .update(roleAssessment)
    .set(normalizeRoleAssessmentSettings(settings))
    .where(
      and(
        eq(roleAssessment.id, roleAssessmentId),
        eq(roleAssessment.organizationId, organizationId),
        ne(roleAssessment.status, RoleAssessmentStatus.Archived),
      ),
    )
    .returning();
  if (!row) throw new RoleAssessmentNotFoundError();

  return toRoleAssessmentSummary(row);
}
