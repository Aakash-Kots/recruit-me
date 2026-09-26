import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import type { CopilotActionPreview } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Built from the server-written preview, so "Ask again" re-asks for exactly the
// change the card showed and the model re-reads the record before proposing it.
/** The composer text that asks the copilot to propose an expired or failed action again. */
export function buildCopilotActionRetryPrompt(
  preview: CopilotActionPreview,
): string {
  switch (preview.kind) {
    case CopilotActionKind.MoveLeadStage:
      return `Move ${preview.candidateName} to ${preview.toStage.name} on ${preview.roleName}`;
    case CopilotActionKind.SetLeadStatus:
      return preview.toStatus === LeadStatus.Active
        ? `Reopen ${preview.candidateName} on ${preview.roleName}`
        : `Mark ${preview.candidateName} as ${LEAD_STATUS_LABELS[preview.toStatus].toLowerCase()} on ${preview.roleName}`;
    case CopilotActionKind.AddLeadNote:
      return `Add a note on ${preview.candidateName} for ${preview.roleName}: ${preview.body}`;
    case CopilotActionKind.CreateRole:
      return `Create a ${preview.name} role`;
    case CopilotActionKind.ShortlistCandidate:
      return `Shortlist ${preview.candidateName} into ${preview.roleName}`;
    case CopilotActionKind.IssueAssessment:
      return `Send ${preview.candidateName} the ${preview.briefTitle} assessment for ${preview.roleName}`;
  }
}
