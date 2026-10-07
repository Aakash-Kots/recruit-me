import {
  COPILOT_ROLE_ASSESSMENT_STATUS_VERBS,
  COPILOT_ROLE_CANDIDATE_STATUS_VERBS,
} from "@/lib/constants/copilot";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { CopilotActionKind } from "@/lib/enums/copilot";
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
/* Helpers — export */
// /////////////////////////////////////////////

// Built from the server-written preview alone, so the headline names exactly
// the change Confirm runs, never the model's description of it.
/** An action card's headline sentence and its context line. */
export function toCopilotActionCardCopy({
  preview,
  deciderName,
}: ToCopilotActionCardCopyInput): CopilotActionCardCopy {
  switch (preview.kind) {
    case CopilotActionKind.SetRoleCandidateStatus:
      return {
        headline: `${COPILOT_ROLE_CANDIDATE_STATUS_VERBS[preview.toStatus]} ${preview.candidateName}`,
        context: preview.roleName,
      };
    case CopilotActionKind.AddRoleCandidateNote:
      return {
        headline: `Add a note on ${preview.candidateName}`,
        context: `${preview.roleName} · posted as ${deciderName}`,
      };
    case CopilotActionKind.CreateRole:
      return {
        headline: `Create role ${preview.name}`,
        context: preview.categoryGuessed
          ? `${ROLE_CATEGORY_LABELS[preview.category]} · guessed from the name`
          : ROLE_CATEGORY_LABELS[preview.category],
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
      };
    case CopilotActionKind.IssueAssessment:
      return {
        headline: `Send “${preview.assessmentTitle}” to ${preview.candidateName}`,
        context: `${preview.roleName} · ~${preview.expectedHours}h`,
      };
    case CopilotActionKind.UpdateRole:
      return {
        headline: `Edit ${preview.roleName}`,
        context: null,
      };
    case CopilotActionKind.CancelAssessment:
      return {
        headline: `Cancel ${preview.candidateName}'s “${preview.assessmentTitle}”`,
        context: preview.roleName,
      };
    case CopilotActionKind.CompleteAssessment:
      return {
        headline: `Complete ${preview.candidateName}'s “${preview.assessmentTitle}”`,
        context: preview.roleName,
      };
    case CopilotActionKind.AddRoleAssessment:
      return {
        headline: `Add “${preview.title}” to ${preview.roleName}`,
        context: preview.activate
          ? "Goes live as soon as it is added"
          : "Added as a draft",
      };
    case CopilotActionKind.UpdateRoleAssessment:
      return {
        headline: `Edit “${preview.assessmentTitle}”`,
        context: preview.roleName,
      };
    case CopilotActionKind.SetRoleAssessmentStatus:
      return {
        headline: `${COPILOT_ROLE_ASSESSMENT_STATUS_VERBS[preview.to]} “${preview.assessmentTitle}”`,
        context: preview.roleName,
      };
    case CopilotActionKind.RemoveRoleAssessment:
      return {
        headline: `Remove “${preview.assessmentTitle}” from ${preview.roleName}`,
        context:
          preview.sentCount === 0
            ? "Deleted, since none were sent from it"
            : `Archived, keeping ${pluralize(preview.sentCount, "sent assessment")}`,
      };
  }
}
