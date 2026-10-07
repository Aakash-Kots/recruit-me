import { ROLE_ASSESSMENT_STATUS_LABELS } from "@/lib/constants/assessments";
import {
  COPILOT_ACTION_DETAIL_ROW_LABELS,
  COPILOT_ROLE_ASSESSMENT_STATUS_VERBS,
  COPILOT_ROLE_CANDIDATE_STATUS_VERBS,
} from "@/lib/constants/copilot";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { describeEnabledEvals } from "@/lib/helpers/assessment-evals/describe-enabled-evals";
import { toCopilotActionDetailEntries } from "@/lib/helpers/copilot/to-copilot-action-detail-entries";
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

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The Details toggle's label, listing each hidden row; null when Details is empty. */
function toDetailsSummary(preview: CopilotActionPreview): string | null {
  const entries = toCopilotActionDetailEntries(preview);
  if (entries.length === 0) return null;
  return entries
    .map(({ row, count }) =>
      count === null
        ? COPILOT_ACTION_DETAIL_ROW_LABELS[row]
        : `${COPILOT_ACTION_DETAIL_ROW_LABELS[row]} ${count}`,
    )
    .join(" · ");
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
        detailsSummary: toDetailsSummary(preview),
      };
    }
    case CopilotActionKind.UpdateRoleAssessment:
      return {
        headline: `Edit “${preview.assessmentTitle}”`,
        context: preview.bumpsVersion
          ? `${preview.roleName} · saves as v${preview.version + 1}, sent ones keep v${preview.version}`
          : preview.roleName,
        detailsSummary: toDetailsSummary(preview),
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
