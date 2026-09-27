import { ASSESSMENT_BRIEF_STATUS_LABELS } from "@/lib/constants/assessments";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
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

type BriefUpdatePreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateBrief }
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

// The body is not repeated: the earlier proposal is in the thread, and the model
// re-reads the brief before it quotes anything again.
/** The changes a brief edit makes, as the clauses of one request. */
function describeBriefChanges(preview: BriefUpdatePreview): string {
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
    case CopilotActionKind.CancelAssessment:
      return `Cancel ${preview.candidateName}'s ${preview.briefTitle} assessment for ${preview.roleName}`;
    case CopilotActionKind.CompleteAssessment:
      return `Mark ${preview.candidateName}'s ${preview.briefTitle} assessment for ${preview.roleName} complete`;
    case CopilotActionKind.CreateBrief:
      return `Write the ${preview.title} brief again${preview.role === null ? "" : ` for the ${preview.role.roleName} role`}${preview.activate ? " and make it live" : ""}`;
    case CopilotActionKind.UpdateBrief:
      return `On the ${preview.briefTitle} brief: ${describeBriefChanges(preview)}`;
    case CopilotActionKind.AddRoleAssessment:
      return `Add the ${preview.briefTitle} brief to the ${preview.roleName} role, given out as ${describeAssessmentTimeBudget(preview.settings).join(", ")}`;
    case CopilotActionKind.RemoveRoleAssessment:
      return `Take the ${preview.briefTitle} brief off the ${preview.roleName} role`;
    case CopilotActionKind.SetBriefStatus:
      return preview.to === AssessmentBriefStatus.Active
        ? `Publish the ${preview.briefTitle} brief`
        : `Move the ${preview.briefTitle} brief to ${ASSESSMENT_BRIEF_STATUS_LABELS[preview.to].toLowerCase()}`;
    case CopilotActionKind.UpdateRoleAssessment:
      return `On the ${preview.roleName} role's ${preview.briefTitle} assessment: ${describeRoleAssessmentChanges(preview.settings).join(", ")}`;
  }
}
