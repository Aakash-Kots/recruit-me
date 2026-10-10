import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import type {
  AssessmentEvalView,
  ListAssessmentEvalTilesInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every visible eval gets a view, so a missing row reads "Not run" rather than
// vanishing; a run for an eval that is not visible is ignored.
/** One view per visible eval, in the order given, each with its run or null. */
export function listAssessmentEvalTiles({
  visible,
  runsByEval,
  calibrationLevelsByEval,
}: ListAssessmentEvalTilesInput): AssessmentEvalView[] {
  return visible.map((assessmentEval) => ({
    eval: assessmentEval,
    label: ASSESSMENT_EVAL_CATALOG[assessmentEval].label,
    run: runsByEval.get(assessmentEval) ?? null,
    calibrationLevels: calibrationLevelsByEval.get(assessmentEval) ?? null,
  }));
}
