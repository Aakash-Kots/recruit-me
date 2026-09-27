import { ASSESSMENT_FORMAT_LABELS } from "@/lib/constants/assessments";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleStatus } from "@/lib/enums/roles";
import { pluralize } from "@/lib/helpers/common/pluralize";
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
    preview.format === null
      ? null
      : `make it ${ASSESSMENT_FORMAT_LABELS[preview.format.to].toLowerCase()}`,
    preview.expectedHours === null
      ? null
      : `expect ${pluralize(preview.expectedHours.to, "hour")}`,
    preview.timeLimitMinutes === null || preview.timeLimitMinutes.to === null
      ? null
      : `allow ${pluralize(preview.timeLimitMinutes.to, "minute")}`,
    preview.deadlineDays === null
      ? null
      : `give ${pluralize(preview.deadlineDays.to, "day")} to submit`,
    preview.stackTags === null
      ? null
      : `tag its stack ${preview.stackTags.to.join(", ")}`,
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
      return `Write the ${preview.title} brief again${preview.roleName === null ? "" : ` for the ${preview.roleName} role`}${preview.activate ? " and make it live" : ""}`;
    case CopilotActionKind.UpdateBrief:
      return `On the ${preview.briefTitle} brief: ${describeBriefChanges(preview)}`;
    case CopilotActionKind.AddRoleBrief:
      return `Add the ${preview.briefTitle} brief to the ${preview.roleName} role`;
    case CopilotActionKind.RemoveRoleBrief:
      return `Take the ${preview.briefTitle} brief off the ${preview.roleName} role`;
  }
}
