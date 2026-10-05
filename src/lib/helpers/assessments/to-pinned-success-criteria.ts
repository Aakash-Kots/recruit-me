import { SUCCESS_CRITERION_ID_PREFIX } from "@/lib/constants/success-criteria";
import type {
  RoleAssessmentSuccessCriterion,
  SuccessCriterionSnapshot,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Ids follow authored order and are minted per attempt, so a later reorder on
// the role assessment never changes which criterion `C2` means for this one.
/** The success criteria an attempt pins at issue, or null when none were set. */
export function toPinnedSuccessCriteria(
  successCriteria: readonly RoleAssessmentSuccessCriterion[],
): SuccessCriterionSnapshot | null {
  if (successCriteria.length === 0) return null;
  return successCriteria.map((criterion, index) => ({
    id: `${SUCCESS_CRITERION_ID_PREFIX}${index + 1}`,
    text: criterion.text,
    priority: criterion.priority,
  }));
}
