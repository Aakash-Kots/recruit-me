import { ROLE_ASSESSMENT_STATUS_LABELS } from "@/lib/constants/assessments";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { SUCCESS_CRITERION_PRIORITY_LABELS } from "@/lib/constants/success-criteria";
import { CodeTaskType, RoleAssessmentStatus } from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleStatus } from "@/lib/enums/roles";
import { describeAssessmentTimeBudget } from "@/lib/helpers/assessments/describe-assessment-settings";
import { describeRoleAssessmentChanges } from "@/lib/helpers/copilot/describe-role-assessment-changes";
import type { CopilotActionPreview } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleUpdatePreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateRole }
>;

type RoleAssessmentUpdatePreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateRoleAssessment }
>;

type RoleAssessmentAddPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.AddRoleAssessment }
>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The changes a role edit makes, as the clauses of one request. */
function describeRoleChanges(preview: RoleUpdatePreview): string {
  const changes = [
    preview.name === null ? null : `rename it ${preview.name.to}`,
    preview.description === null
      ? null
      : preview.description.to === null
        ? "clear its description"
        : `set its description to: ${preview.description.to}`,
    preview.category === null
      ? null
      : `file it under ${ROLE_CATEGORY_LABELS[preview.category.to]}`,
    preview.status === null
      ? null
      : preview.status.to === RoleStatus.Closed
        ? "close it"
        : "reopen it",
  ].filter((change) => change !== null);
  return changes.join(", ");
}

/** A new role assessment's task type and starting repository, as trailing clauses; empty for a General task from a blank repo. */
function describeRoleAssessmentStart(
  preview: RoleAssessmentAddPreview,
): string {
  const { codeTaskType } = preview.settings;
  const taskType =
    codeTaskType === null || codeTaskType === CodeTaskType.General
      ? ""
      : ` with task type ${CODE_TASK_TYPE_POLICIES[codeTaskType].label}`;
  const repository =
    preview.templateRepositoryFullName === null
      ? ""
      : `, starting from ${preview.templateRepositoryFullName}`;
  return `${taskType}${repository}`;
}

// The body is not repeated: the earlier proposal is in the thread, and the model
// re-reads the assessment before it quotes anything again.
/** The changes a role assessment edit makes, as the clauses of one request. */
function describeRoleAssessmentEdit(
  preview: RoleAssessmentUpdatePreview,
): string {
  const changes = [
    preview.title === null ? null : `retitle it ${preview.title.to}`,
    preview.body === null ? null : "make the same body changes again",
    preview.stackTags === null
      ? null
      : `tag its stack ${preview.stackTags.to.join(", ")}`,
    preview.templateRepository === null
      ? null
      : preview.templateRepository.to === null
        ? "start candidates from a blank repository"
        : `start candidates from ${preview.templateRepository.to}`,
    preview.successCriteria === null
      ? null
      : preview.successCriteria.to.length === 0
        ? "clear its success criteria"
        : `set its success criteria to ${preview.successCriteria.to
            .map(
              (criterion) =>
                `"${criterion.text}" (${SUCCESS_CRITERION_PRIORITY_LABELS[criterion.priority].toLowerCase()})`,
            )
            .join("; ")}`,
    preview.codeTaskReference === null
      ? null
      : "rewrite its grader reference the same way",
    ...(preview.settings === null
      ? []
      : describeRoleAssessmentChanges(preview.settings)),
  ].filter((change) => change !== null);
  return changes.join(", ");
}

// Built from the server-written preview, so "Ask again" re-asks for exactly the
// change the card showed and the model re-reads the record before proposing it.
/** The composer text that asks the copilot to propose an expired or failed action again. */
export function buildCopilotActionRetryPrompt(
  preview: CopilotActionPreview,
): string {
  switch (preview.kind) {
    case CopilotActionKind.SetRoleCandidateStatus:
      return preview.toStatus === RoleCandidateStatus.Active
        ? `Reopen ${preview.candidateName} on ${preview.roleName}`
        : `Mark ${preview.candidateName} as ${ROLE_CANDIDATE_STATUS_LABELS[preview.toStatus].toLowerCase()} on ${preview.roleName}`;
    case CopilotActionKind.AddRoleCandidateNote:
      return `Add a note on ${preview.candidateName} for ${preview.roleName}: ${preview.body}`;
    case CopilotActionKind.CreateRole:
      return `Create a ${preview.name} role`;
    case CopilotActionKind.ShortlistCandidate:
      return `Shortlist ${preview.candidateName} into ${preview.roleName}`;
    case CopilotActionKind.IssueAssessment:
      return `Send ${preview.candidateName} the ${preview.assessmentTitle} assessment for ${preview.roleName}`;
    case CopilotActionKind.UpdateRole:
      return `On the ${preview.roleName} role: ${describeRoleChanges(preview)}`;
    case CopilotActionKind.CancelAssessment:
      return `Cancel ${preview.candidateName}'s ${preview.assessmentTitle} assessment for ${preview.roleName}`;
    case CopilotActionKind.CompleteAssessment:
      return `Mark ${preview.candidateName}'s ${preview.assessmentTitle} assessment for ${preview.roleName} complete`;
    case CopilotActionKind.AddRoleAssessment:
      return `Write the ${preview.title} assessment again for the ${preview.roleName} role${describeRoleAssessmentStart(preview)}, given out as ${describeAssessmentTimeBudget(preview.settings).join(", ")}${preview.activate ? ", and make it live" : ""}`;
    case CopilotActionKind.UpdateRoleAssessment:
      return `On the ${preview.roleName} role's ${preview.assessmentTitle} assessment: ${describeRoleAssessmentEdit(preview)}`;
    case CopilotActionKind.RemoveRoleAssessment:
      return `Take the ${preview.assessmentTitle} assessment off the ${preview.roleName} role`;
    case CopilotActionKind.SetRoleAssessmentStatus:
      return preview.to === RoleAssessmentStatus.Active
        ? `Publish the ${preview.roleName} role's ${preview.assessmentTitle} assessment`
        : `Move the ${preview.roleName} role's ${preview.assessmentTitle} assessment to ${ROLE_ASSESSMENT_STATUS_LABELS[preview.to].toLowerCase()}`;
  }
}
