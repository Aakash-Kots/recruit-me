import { and, eq, isNull } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefNotOnRoleError } from "@/lib/errors/assessments";
import type { RemovedRoleAssessment } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  lockRoleForOrganization,
  renumberRoleAssessments,
  takeRoleAssessmentOffRole,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RemoveRoleAssessmentServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  briefId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One assessment rather than the whole list, so a removal never undoes a
// reorder saved in settings meanwhile.
/** Take one brief off a role, archiving it when it has attempts, and close the gap in the order. */
export async function removeRoleAssessment({
  organizationId,
  actorUserId,
  roleId,
  briefId,
  database = db,
}: RemoveRoleAssessmentServiceInput): Promise<RemovedRoleAssessment> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    await lockRoleForOrganization({ organizationId, roleId, database: transaction });

    const [row] = await transaction
      .select({ id: roleAssessment.id })
      .from(roleAssessment)
      .where(
        and(
          eq(roleAssessment.roleId, roleId),
          eq(roleAssessment.briefId, briefId),
          isNull(roleAssessment.archivedAt),
        ),
      )
      .limit(1);
    if (!row) throw new BriefNotOnRoleError();

    const removed = await takeRoleAssessmentOffRole({
      roleAssessmentId: row.id,
      transaction,
    });
    await renumberRoleAssessments({ roleId, transaction });
    return removed;
  });
}
