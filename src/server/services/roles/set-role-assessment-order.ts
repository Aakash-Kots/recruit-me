import { and, eq, ne } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { diffRoleAssessmentOrder } from "@/lib/helpers/roles/diff-role-assessment-order";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  lockRoleForOrganization,
  readRoleAssessments,
  takeRoleAssessmentOffRole,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetRoleAssessmentOrderServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  /** Every non-archived assessment the role should keep, in order. */
  roleAssessmentIds: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Reordering and removing are one write; adding goes through the role page's
// dialog, since it needs settings. A left-out row is removed by the same rule
// as removing it alone: archived with attempts, deleted without.
/** Keep only the listed assessments on a role, in the listed order. */
export async function setRoleAssessmentOrder({
  organizationId,
  actorUserId,
  roleId,
  roleAssessmentIds,
  database = db,
}: SetRoleAssessmentOrderServiceInput): Promise<RoleAssessmentSummary[]> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    await lockRoleForOrganization({ organizationId, roleId, database: transaction });

    const current = await transaction
      .select({ id: roleAssessment.id, position: roleAssessment.position })
      .from(roleAssessment)
      .where(
        and(
          eq(roleAssessment.roleId, roleId),
          ne(roleAssessment.status, RoleAssessmentStatus.Archived),
        ),
      );
    const diff = diffRoleAssessmentOrder({ current, nextIds: roleAssessmentIds });

    for (const removedId of diff.removes) {
      await takeRoleAssessmentOffRole({ roleAssessmentId: removedId, transaction });
    }
    for (const entry of diff.updates) {
      await transaction
        .update(roleAssessment)
        .set({ position: entry.position })
        .where(eq(roleAssessment.id, entry.id));
    }

    return readRoleAssessments({
      organizationId,
      roleIds: [roleId],
      includeArchived: false,
      database: transaction,
    });
  });
}
