import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RoleAssessmentNotActiveError } from "@/lib/errors/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  findRoleAssessmentForOrganization,
  findRoleAssessmentPublishBlocker,
  lockRoleAssessmentForOrganization,
  lockRoleForOrganization,
  nextRoleAssessmentPosition,
  renumberRoleAssessments,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetRoleAssessmentStatusServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  status: RoleAssessmentStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Publishing is the gate, not saving: a draft may sit half-written for days.
// The template repository is not re-checked here, since provisioning has to
// re-check it anyway. Archiving leaves the role's order and restoring rejoins
// it at the end.
/** Publish, un-publish, archive or restore a role assessment, refusing to publish one a candidate couldn't take. */
export async function setRoleAssessmentStatus({
  organizationId,
  actorUserId,
  roleAssessmentId,
  status,
  database = db,
}: SetRoleAssessmentStatusServiceInput): Promise<RoleAssessmentSummary> {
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
    const locked = await lockRoleAssessmentForOrganization({
      organizationId,
      roleAssessmentId,
      database: transaction,
    });
    if (!locked) throw new RoleAssessmentNotFoundError();

    const publishBlocker =
      status === RoleAssessmentStatus.Active
        ? findRoleAssessmentPublishBlocker(locked)
        : null;
    if (publishBlocker !== null) throw new RoleAssessmentNotActiveError(publishBlocker);

    const wasArchived = locked.status === RoleAssessmentStatus.Archived;
    const isArchived = status === RoleAssessmentStatus.Archived;
    const position =
      wasArchived && !isArchived
        ? await nextRoleAssessmentPosition({ roleId: locked.roleId, transaction })
        : locked.position;

    // The version is untouched on purpose: a status change alters nothing a
    // candidate was asked to build.
    const [updated] = await transaction
      .update(roleAssessment)
      .set({ status, position })
      .where(eq(roleAssessment.id, roleAssessmentId))
      .returning();
    if (!updated) throw new RoleAssessmentNotFoundError();

    if (isArchived && !wasArchived) {
      await renumberRoleAssessments({ roleId: locked.roleId, transaction });
    }
    return toRoleAssessmentSummary(updated);
  });
}
