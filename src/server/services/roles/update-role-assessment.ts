import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentKind, RoleAssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { areFollowUpQuestionsEqual } from "@/lib/helpers/assessments/are-follow-up-questions-equal";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  assertOrganizationHoldsAiKeys,
  findRoleAssessmentForOrganization,
  lockRoleAssessmentForOrganization,
  lockRoleForOrganization,
  toRoleAssessmentColumns,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";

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

// Attempts pin their settings when sent, so a settings change reaches the next
// send only. The follow-up questions are content: changing them on an issued
// assessment bumps its version. An archived one is read-only until restored,
// and the kind and task type are fixed at creation.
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

  const existing = await findRoleAssessmentForOrganization({
    organizationId,
    roleAssessmentId,
    database,
  });
  if (!existing) throw new RoleAssessmentNotFoundError();
  if (settings.kind !== existing.kind) {
    throw new AssessmentKindMismatchError(
      "An assessment's type can't be changed once it's created",
    );
  }
  if (
    settings.kind === AssessmentKind.Code &&
    resolveCodeTaskType(settings.codeTaskType) !==
      resolveCodeTaskType(toCodeTaskType(existing.codeTaskType))
  ) {
    throw new AssessmentKindMismatchError(
      "An assessment's task type can't be changed once it's created",
    );
  }

  await assertOrganizationHoldsAiKeys({ organizationId, settings, database });

  // The role first, in the same order as every other write to its assessments,
  // so two saves cannot both compute the same next version.
  return database.transaction(async (transaction) => {
    await lockRoleForOrganization({
      organizationId,
      roleId: existing.roleId,
      database: transaction,
    });
    const locked = await lockRoleAssessmentForOrganization({
      organizationId,
      roleAssessmentId,
      database: transaction,
    });
    if (!locked || locked.status === RoleAssessmentStatus.Archived) {
      throw new RoleAssessmentNotFoundError();
    }

    const columns = toRoleAssessmentColumns(settings);
    const questionsChanged = !areFollowUpQuestionsEqual(
      locked.followUpQuestions,
      columns.followUpQuestions,
    );
    const nextVersion =
      questionsChanged && locked.firstIssuedAt !== null
        ? locked.version + 1
        : locked.version;

    const [updated] = await transaction
      .update(roleAssessment)
      // The stored type, so a legacy null stays null rather than turning General.
      .set({
        ...columns,
        codeTaskType: locked.codeTaskType,
        version: nextVersion,
      })
      .where(eq(roleAssessment.id, roleAssessmentId))
      .returning();
    if (!updated) throw new RoleAssessmentNotFoundError();

    return toRoleAssessmentSummary(updated);
  });
}
