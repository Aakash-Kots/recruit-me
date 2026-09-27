import { ASSESSMENT_EVALS_AVAILABLE } from "@/lib/constants/assessment-evals";
import { AssessmentEval } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Assessments pin every eval by default, runnability included, so the pin alone
// would show a "Not run" tile for an eval with no pipeline on every board.
/** The pinned evals with a shipped pipeline, in catalog order. */
export function listVisibleAssessmentEvals(
  pinned: readonly AssessmentEval[],
): AssessmentEval[] {
  return Object.values(AssessmentEval).filter(
    (entry) => pinned.includes(entry) && ASSESSMENT_EVALS_AVAILABLE.includes(entry),
  );
}
