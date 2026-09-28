import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import type { RemovedRoleAssessment } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  findRoleAssessmentForOrganization,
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
  roleAssessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One assessment rather than the whole list, so a removal never undoes a
// reorder saved in settings meanwhile.
/** Take one assessment off its role, archiving it when it has attempts, and close the gap in the order. */
export async function removeRoleAssessment({
  organizationId,
  actorUserId,
  roleAssessmentId,
  database = db,
}: RemoveRoleAssessmentServiceInput): Promise<RemovedRoleAssessment> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const found = await findRoleAssessmentForOrganization({
      organizationId,
      roleAssessmentId,
      database: transaction,
    });
    if (!found) throw new RoleAssessmentNotFoundError();
    await lockRoleForOrganization({
      organizationId,
      roleId: found.roleId,
      database: transaction,
    });

    // Re-read under the role lock, so a concurrent removal cannot archive it twice.
    const row = await findRoleAssessmentForOrganization({
      organizationId,
      roleAssessmentId,
      database: transaction,
    });
    if (!row || row.status === RoleAssessmentStatus.Archived) {
      throw new RoleAssessmentNotFoundError();
    }

    const removed = await takeRoleAssessmentOffRole({
      roleAssessmentId,
      transaction,
    });
    await renumberRoleAssessments({ roleId: row.roleId, transaction });
    return removed;
  });
}
