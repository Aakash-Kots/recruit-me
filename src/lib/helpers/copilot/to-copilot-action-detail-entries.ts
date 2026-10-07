import { CodeTaskType } from "@/lib/enums/assessments";
import { CopilotActionDetailRow, CopilotActionKind } from "@/lib/enums/copilot";
import { describeEnabledEvals } from "@/lib/helpers/assessment-evals/describe-enabled-evals";
import { areFollowUpQuestionsEqual } from "@/lib/helpers/assessments/are-follow-up-questions-equal";
import type { CopilotActionPreview } from "@/lib/schemas";
import type { CopilotActionDetailEntry } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.AddRoleAssessment }
>;

type UpdateRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateRoleAssessment }
>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Which rows a new assessment's Details holds. */
function toAddRoleAssessmentEntries(
  preview: AddRoleAssessmentPreview,
): CopilotActionDetailEntry[] {
  const { settings } = preview;
  return [
    ...(preview.successCriteria.length > 0
      ? [
          {
            row: CopilotActionDetailRow.SuccessCriteria,
            count: preview.successCriteria.length,
          },
        ]
      : []),
    ...(settings.followUp.enabled
      ? [
          {
            row: CopilotActionDetailRow.FollowUp,
            count: settings.followUp.questions.length,
          },
        ]
      : []),
    ...(preview.codeTaskReference !== null
      ? [{ row: CopilotActionDetailRow.Reference, count: null }]
      : []),
    ...(settings.codeTaskType !== null &&
    settings.codeTaskType !== CodeTaskType.General
      ? [{ row: CopilotActionDetailRow.TaskType, count: null }]
      : []),
    ...(preview.templateRepositoryFullName !== null
      ? [{ row: CopilotActionDetailRow.Template, count: null }]
      : []),
    ...(preview.stackTags.length > 0
      ? [{ row: CopilotActionDetailRow.Stack, count: null }]
      : []),
    { row: CopilotActionDetailRow.Settings, count: null },
  ];
}

/** Which rows an assessment edit's Details holds; settings that read the same are skipped. */
function toUpdateRoleAssessmentEntries(
  preview: UpdateRoleAssessmentPreview,
): CopilotActionDetailEntry[] {
  const { settings } = preview;
  const changesFollowUp =
    settings !== null &&
    !areFollowUpQuestionsEqual(
      settings.from.followUp.questions,
      settings.to.followUp.questions,
    );
  const changesEvals =
    settings !== null &&
    describeEnabledEvals(settings.from.enabledEvals) !==
      describeEnabledEvals(settings.to.enabledEvals);
  return [
    ...(preview.successCriteria !== null
      ? [
          {
            row: CopilotActionDetailRow.SuccessCriteria,
            count: preview.successCriteria.to.length,
          },
        ]
      : []),
    ...(settings !== null && changesFollowUp
      ? [
          {
            row: CopilotActionDetailRow.FollowUp,
            count: settings.to.followUp.questions.length,
          },
        ]
      : []),
    ...(preview.codeTaskReference !== null
      ? [{ row: CopilotActionDetailRow.Reference, count: null }]
      : []),
    ...(changesEvals
      ? [{ row: CopilotActionDetailRow.Evals, count: null }]
      : []),
    ...(preview.templateRepository !== null
      ? [{ row: CopilotActionDetailRow.Template, count: null }]
      : []),
    ...(preview.stackTags !== null
      ? [{ row: CopilotActionDetailRow.Stack, count: null }]
      : []),
  ];
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// The one place a card decides what Details holds, so the toggle's label and
// the rows behind it can't disagree.
/** The rows an action card folds behind Details, in render order; empty for kinds with none. */
export function toCopilotActionDetailEntries(
  preview: CopilotActionPreview,
): CopilotActionDetailEntry[] {
  switch (preview.kind) {
    case CopilotActionKind.AddRoleAssessment:
      return toAddRoleAssessmentEntries(preview);
    case CopilotActionKind.UpdateRoleAssessment:
      return toUpdateRoleAssessmentEntries(preview);
    default:
      return [];
  }
}
