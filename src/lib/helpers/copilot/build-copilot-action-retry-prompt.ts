import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleStatus } from "@/lib/enums/roles";
import type { CopilotActionPreview } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleUpdatePreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateRole }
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
    case CopilotActionKind.UpdateRole:
      return `On the ${preview.roleName} role: ${describeRoleChanges(preview)}`;
    case CopilotActionKind.EditRoleStages: {
      const moves = preview.removals.flatMap((removal) =>
        removal.movesTo === null
          ? []
          : [`move the leads in ${removal.stage.name} to ${removal.movesTo.name}`],
      );
      const stages = `Set the ${preview.roleName} role's stages to ${preview.after.map((stage) => stage.name).join(" → ")}`;
      return moves.length === 0 ? stages : `${stages}, and ${moves.join(" and ")}`;
    }
    case CopilotActionKind.CancelAssessment:
      return `Cancel ${preview.candidateName}'s ${preview.briefTitle} assessment for ${preview.roleName}`;
    case CopilotActionKind.CompleteAssessment: {
      const complete = `Mark ${preview.candidateName}'s ${preview.briefTitle} assessment for ${preview.roleName} complete`;
      return preview.toStage === null
        ? complete
        : `${complete} and move them to ${preview.toStage.name}`;
    }
  }
}
