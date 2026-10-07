import { ROLE_ASSESSMENT_STATUS_LABELS } from "@/lib/constants/assessments";
import {
  COPILOT_ROLE_ASSESSMENT_STATUS_VERBS,
  COPILOT_ROLE_CANDIDATE_STATUS_VERBS,
} from "@/lib/constants/copilot";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { CodeTaskType, RoleAssessmentStatus } from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { describeEnabledEvals } from "@/lib/helpers/assessment-evals/describe-enabled-evals";
import { areFollowUpQuestionsEqual } from "@/lib/helpers/assessments/are-follow-up-questions-equal";
import { describeAssessmentTimeBudget } from "@/lib/helpers/assessments/describe-assessment-settings";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { CopilotActionPreview } from "@/lib/schemas";
import type { CopilotActionCardCopy } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCopilotActionCardCopyInput = {
  preview: CopilotActionPreview;
  /** Who confirms, as the card names them to this viewer: "you" or the author. */
  deciderName: string;
};

type AddRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.AddRoleAssessment }
>;

type UpdateRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateRoleAssessment }
>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DETAILS_SEPARATOR = " · ";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** What a new assessment's Details holds, in the order the rows render. */
function toAddRoleAssessmentDetails(
  preview: AddRoleAssessmentPreview,
): string[] {
  const { settings } = preview;
  return [
    ...(preview.successCriteria.length > 0
      ? [`criteria ${preview.successCriteria.length}`]
      : []),
    ...(settings.followUp.enabled
      ? [`follow-up ${settings.followUp.questions.length}`]
      : []),
    ...(preview.codeTaskReference !== null ? ["reference"] : []),
    ...(settings.codeTaskType !== null &&
    settings.codeTaskType !== CodeTaskType.General
      ? ["task type"]
      : []),
    ...(preview.templateRepositoryFullName !== null ? ["template"] : []),
    ...(preview.stackTags.length > 0 ? ["stack"] : []),
    "settings",
  ];
}

/** What an assessment edit's Details holds, in the order the rows render. */
function toUpdateRoleAssessmentDetails(
  preview: UpdateRoleAssessmentPreview,
): string[] {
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
      ? [`criteria ${preview.successCriteria.to.length}`]
      : []),
    ...(settings !== null && changesFollowUp
      ? [`follow-up ${settings.to.followUp.questions.length}`]
      : []),
    ...(preview.codeTaskReference !== null ? ["reference"] : []),
    ...(changesEvals ? ["evals"] : []),
    ...(preview.templateRepository !== null ? ["template"] : []),
    ...(preview.stackTags !== null ? ["stack"] : []),
  ];
}

/** Join a Details list into its toggle label, or null when the list is empty. */
function toDetailsSummary(details: string[]): string | null {
  return details.length === 0 ? null : details.join(DETAILS_SEPARATOR);
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Built from the server-written preview alone, so the headline names exactly
// the change Confirm runs, never the model's description of it.
/** An action card's headline sentence, its context line, and the label of what Details hides. */
export function toCopilotActionCardCopy({
  preview,
  deciderName,
}: ToCopilotActionCardCopyInput): CopilotActionCardCopy {
  switch (preview.kind) {
    case CopilotActionKind.SetRoleCandidateStatus:
      return {
        headline: `${COPILOT_ROLE_CANDIDATE_STATUS_VERBS[preview.toStatus]} ${preview.candidateName}`,
        context: preview.roleName,
        detailsSummary: null,
      };
    case CopilotActionKind.AddRoleCandidateNote:
      return {
        headline: `Add a note on ${preview.candidateName}`,
        context: `${preview.roleName} · posted as ${deciderName}`,
        detailsSummary: null,
      };
    case CopilotActionKind.CreateRole:
      return {
        headline: `Create role ${preview.name}`,
        context: preview.categoryGuessed
          ? `${ROLE_CATEGORY_LABELS[preview.category]} · guessed from the name`
          : ROLE_CATEGORY_LABELS[preview.category],
        detailsSummary: null,
      };
    case CopilotActionKind.ShortlistCandidate:
      return {
        headline: `Shortlist ${preview.candidateName} for ${preview.roleName}`,
        context:
          preview.otherRoleCandidates.length === 0
            ? null
            : `Also on: ${preview.otherRoleCandidates
                .map(
                  (other) =>
                    `${other.roleName} (${ROLE_CANDIDATE_STATUS_LABELS[other.status]})`,
                )
                .join(", ")}`,
        detailsSummary: null,
      };
    case CopilotActionKind.IssueAssessment:
      return {
        headline: `Send “${preview.assessmentTitle}” to ${preview.candidateName}`,
        context: `${preview.roleName} · ~${preview.expectedHours}h`,
        detailsSummary: null,
      };
    case CopilotActionKind.UpdateRole:
      return {
        headline: `Edit ${preview.roleName}`,
        context: null,
        detailsSummary: null,
      };
    case CopilotActionKind.CancelAssessment:
      return {
        headline: `Cancel ${preview.candidateName}'s “${preview.assessmentTitle}”`,
        context: preview.roleName,
        detailsSummary: null,
      };
    case CopilotActionKind.CompleteAssessment:
      return {
        headline: `Complete ${preview.candidateName}'s “${preview.assessmentTitle}”`,
        context: preview.roleName,
        detailsSummary: null,
      };
    case CopilotActionKind.AddRoleAssessment: {
      const status =
        ROLE_ASSESSMENT_STATUS_LABELS[
          preview.activate
            ? RoleAssessmentStatus.Active
            : RoleAssessmentStatus.Draft
        ];
      const [timeBudget] = describeAssessmentTimeBudget(preview.settings);
      return {
        headline: `Add “${preview.title}” to ${preview.roleName}`,
        context: [
          status,
          ...(timeBudget === undefined ? [] : [timeBudget]),
          describeEnabledEvals(preview.settings.enabledEvals),
        ].join(" · "),
        detailsSummary: toDetailsSummary(toAddRoleAssessmentDetails(preview)),
      };
    }
    case CopilotActionKind.UpdateRoleAssessment:
      return {
        headline: `Edit “${preview.assessmentTitle}”`,
        context: preview.bumpsVersion
          ? `${preview.roleName} · saves as v${preview.version + 1}, sent ones keep v${preview.version}`
          : preview.roleName,
        detailsSummary: toDetailsSummary(
          toUpdateRoleAssessmentDetails(preview),
        ),
      };
    case CopilotActionKind.SetRoleAssessmentStatus:
      return {
        headline: `${COPILOT_ROLE_ASSESSMENT_STATUS_VERBS[preview.to]} “${preview.assessmentTitle}”`,
        context: preview.roleName,
        detailsSummary: null,
      };
    case CopilotActionKind.RemoveRoleAssessment:
      return {
        headline: `Remove “${preview.assessmentTitle}” from ${preview.roleName}`,
        context:
          preview.sentCount === 0
            ? "Deleted, since none were sent from it"
            : `Archived, keeping ${pluralize(preview.sentCount, "sent assessment")}`,
        detailsSummary: null,
      };
  }
}
