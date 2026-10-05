import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import type { RoleAssessmentSuccessCriterion } from "@/lib/schemas";
import type { SuccessCriterionDraft } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BLANK_SUCCESS_CRITERION: RoleAssessmentSuccessCriterion = {
  text: "",
  priority: SuccessCriterionPriority.Must,
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A criterion as an editable row with its own key; a blank one at Must by default. */
export function createSuccessCriterionDraft(
  criterion: RoleAssessmentSuccessCriterion = BLANK_SUCCESS_CRITERION,
): SuccessCriterionDraft {
  return {
    key: crypto.randomUUID(),
    text: criterion.text,
    priority: criterion.priority,
  };
}
