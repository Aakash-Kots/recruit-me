import { ASSESSMENT_EVALS_RELEASED } from "@/lib/constants/assessment-evals";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether an eval's levels are shown, rather than stored and read as "In calibration". */
export function isEvalReleased(assessmentEval: AssessmentEval): boolean {
  return ASSESSMENT_EVALS_RELEASED.includes(assessmentEval);
}
