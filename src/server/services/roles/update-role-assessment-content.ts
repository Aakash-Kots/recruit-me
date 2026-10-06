import { dequal } from "dequal";
import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentKind } from "@/lib/enums/assessments";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { areFollowUpQuestionsEqual } from "@/lib/helpers/assessments/are-follow-up-questions-equal";
import { assertCodeTaskReferenceMatches } from "@/lib/helpers/assessments/assert-code-task-reference-matches";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import type {
  CodeTaskReference,
  RoleAssessmentFollowUpQuestion,
  RoleAssessmentSuccessCriterion,
  SimulationExercise,
} from "@/lib/schemas";
import type { SavedRoleAssessmentContent } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  findRoleAssessmentForOrganization,
  lockRoleAssessmentForOrganization,
  lockRoleForOrganization,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";
import { validateTemplateRepository } from "@/server/services/roles/validate-template-repository";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateRoleAssessmentContentServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  title: string;
  body: string;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  /** Replaces the follow-up questions in the same version bump; undefined keeps them. */
  followUpQuestions?: RoleAssessmentFollowUpQuestion[];
  /** Replaces a simulation's scenario in the same version bump; undefined keeps it. */
  exercises?: SimulationExercise[];
  /** Replaces a code assessment's success criteria in the same version bump; undefined keeps them. */
  successCriteria?: RoleAssessmentSuccessCriterion[];
  /** Replaces a code assessment's grader reference in the same version bump; undefined keeps it. */
  codeTaskReference?: CodeTaskReference | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Editing one that has already gone out to somebody bumps its version, so an
// attempt can tell it was issued against an earlier edit.
/** Save a role assessment's content, versioning it if it has been issued. */
export async function updateRoleAssessmentContent({
  organizationId,
  actorUserId,
  roleAssessmentId,
  title,
  body,
  stackTags,
  templateRepositoryFullName,
  followUpQuestions,
  exercises,
  successCriteria,
  codeTaskReference,
  database = db,
}: UpdateRoleAssessmentContentServiceInput): Promise<SavedRoleAssessmentContent> {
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

  // Checked out here rather than inside the transaction: a GitHub round trip
  // holding a row lock open is how a slow API becomes a stuck workspace.
  // GitHub's own casing is stored, so provisioning cannot 404 on a spelling.
  let nextTemplateRepositoryFullName = templateRepositoryFullName;
  if (
    templateRepositoryFullName !== null &&
    templateRepositoryFullName !== existing.templateRepositoryFullName
  ) {
    const checked = await validateTemplateRepository({
      organizationId,
      actorUserId,
      templateRepositoryFullName,
      database,
    });
    nextTemplateRepositoryFullName = checked.fullName;
  }

  // The role first, in the same order as every other write to its assessments.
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
    if (!locked) throw new RoleAssessmentNotFoundError();
    if (
      exercises !== undefined &&
      toAssessmentKindFields(locked).kind !== AssessmentKind.Simulation
    ) {
      throw new AssessmentKindMismatchError(
        "Only a job simulation has a scenario",
      );
    }
    if (
      successCriteria !== undefined &&
      successCriteria.length > 0 &&
      toAssessmentKindFields(locked).kind !== AssessmentKind.Code
    ) {
      throw new AssessmentKindMismatchError(
        "Only a code assessment has success criteria",
      );
    }
    const nextCodeTaskReference =
      codeTaskReference === undefined
        ? locked.codeTaskReference
        : codeTaskReference;
    assertCodeTaskReferenceMatches({
      kind: toAssessmentKindFields(locked).kind,
      codeTaskType: toCodeTaskType(locked.codeTaskType),
      codeTaskReference: nextCodeTaskReference,
    });

    // Autosave and publish both save whatever is on screen; an unchanged save
    // must not write, or an issued one would gain a version for nothing.
    const nextFollowUpQuestions = followUpQuestions ?? locked.followUpQuestions;
    const nextExercises = exercises ?? locked.exercises;
    const nextSuccessCriteria = successCriteria ?? locked.successCriteria;
    const isUnchanged =
      locked.title === title &&
      locked.body === body &&
      locked.templateRepositoryFullName === nextTemplateRepositoryFullName &&
      locked.stackTags.length === stackTags.length &&
      locked.stackTags.every((tag, index) => tag === stackTags[index]) &&
      areFollowUpQuestionsEqual(
        locked.followUpQuestions,
        nextFollowUpQuestions,
      ) &&
      dequal(locked.exercises, nextExercises) &&
      dequal(locked.successCriteria, nextSuccessCriteria) &&
      dequal(locked.codeTaskReference, nextCodeTaskReference);
    if (isUnchanged) {
      return {
        roleAssessment: toRoleAssessmentSummary(locked),
        body: locked.body,
      };
    }

    const nextVersion =
      locked.firstIssuedAt === null ? locked.version : locked.version + 1;

    const [updated] = await transaction
      .update(roleAssessment)
      .set({
        title,
        body,
        stackTags,
        templateRepositoryFullName: nextTemplateRepositoryFullName,
        followUpQuestions: nextFollowUpQuestions,
        exercises: nextExercises,
        successCriteria: nextSuccessCriteria,
        codeTaskReference: nextCodeTaskReference,
        version: nextVersion,
      })
      .where(eq(roleAssessment.id, roleAssessmentId))
      .returning();
    if (!updated) throw new RoleAssessmentNotFoundError();

    return {
      roleAssessment: toRoleAssessmentSummary(updated),
      body: updated.body,
    };
  });
}
