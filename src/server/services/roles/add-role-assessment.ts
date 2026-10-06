import { CODE_TASK_TYPES_AVAILABLE } from "@/lib/constants/code-task-types";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AssessmentKind,
  RoleAssessmentCreateIntent,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import {
  CodeTaskTypeUnavailableError,
  RoleAssessmentNotActiveError,
} from "@/lib/errors/assessments";
import { findRoleAssessmentContentPublishBlocker } from "@/lib/helpers/assessments/find-role-assessment-content-publish-blocker";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import type {
  CodeTaskReference,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
  SimulationExercise,
} from "@/lib/schemas";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  appendRoleAssessment,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";
import { validateTemplateRepository } from "@/server/services/roles/validate-template-repository";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddRoleAssessmentServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  title: string;
  settings: RoleAssessmentSettings;
  exercises: SimulationExercise[] | null;
  body: string;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  successCriteria: RoleAssessmentSuccessCriterion[];
  codeTaskReference: CodeTaskReference | null;
  intent: RoleAssessmentCreateIntent;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One assessment rather than the whole list, so an add from the role page can
// never undo a reorder someone else just saved in settings. Publishing here is
// held to the same gate as publishing a draft later.
/** Add an assessment to the end of a role's assessments, as a draft or already active. */
export async function addRoleAssessment({
  organizationId,
  actorUserId,
  roleId,
  title,
  settings,
  exercises,
  body,
  stackTags,
  templateRepositoryFullName,
  successCriteria,
  codeTaskReference,
  intent,
  database = db,
}: AddRoleAssessmentServiceInput): Promise<RoleAssessmentSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  if (
    settings.kind === AssessmentKind.Code &&
    !CODE_TASK_TYPES_AVAILABLE.includes(
      resolveCodeTaskType(settings.codeTaskType),
    )
  ) {
    throw new CodeTaskTypeUnavailableError();
  }
  const isPublishing = intent === RoleAssessmentCreateIntent.Publish;
  const publishBlocker = isPublishing
    ? findRoleAssessmentContentPublishBlocker({
        kind: settings.kind,
        body,
        exercises,
        timeLimitMinutes: settings.timeLimitMinutes,
        codeTaskType: settings.codeTaskType,
        codeTaskReference,
        templateRepositoryFullName,
      })
    : null;
  if (publishBlocker !== null)
    throw new RoleAssessmentNotActiveError(publishBlocker);

  // Checked before the transaction so a slow GitHub round trip never holds the
  // role's lock; GitHub's own casing is stored so provisioning can't 404 on it.
  const checkedTemplateRepositoryFullName =
    templateRepositoryFullName === null
      ? null
      : (
          await validateTemplateRepository({
            organizationId,
            actorUserId,
            templateRepositoryFullName,
            database,
          })
        ).fullName;

  return database.transaction(async (transaction) => {
    const row = await appendRoleAssessment({
      organizationId,
      actorUserId,
      roleId,
      title,
      settings,
      exercises,
      body,
      stackTags,
      templateRepositoryFullName: checkedTemplateRepositoryFullName,
      successCriteria,
      codeTaskReference,
      status: isPublishing
        ? RoleAssessmentStatus.Active
        : RoleAssessmentStatus.Draft,
      transaction,
    });
    return toRoleAssessmentSummary(row);
  });
}
