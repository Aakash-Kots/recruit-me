import type { RoleAssessmentSuccessCriterion } from "@/lib/schemas";
import type { SuccessCriterionDraft } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A blank row is one the author added and never filled, so it is dropped
// rather than holding the page back.
/** The criteria as saved: blank rows dropped, text trimmed and row keys stripped. */
export function toRoleAssessmentSuccessCriteria(
  drafts: readonly SuccessCriterionDraft[],
): RoleAssessmentSuccessCriterion[] {
  return drafts
    .map((draft) => ({ text: draft.text.trim(), priority: draft.priority }))
    .filter((criterion) => criterion.text !== "");
}
