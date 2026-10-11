import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { findAwaitedEvalUpstream } from "@/lib/helpers/assessment-evals/are-eval-upstreams-settled";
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
  headRuns,
}: ListAssessmentEvalTilesInput): AssessmentEvalView[] {
  return visible.map((assessmentEval) => ({
    eval: assessmentEval,
    label: ASSESSMENT_EVAL_CATALOG[assessmentEval].label,
    run: runsByEval.get(assessmentEval) ?? null,
    calibrationLevels: calibrationLevelsByEval.get(assessmentEval) ?? null,
    awaitingUpstream: findAwaitedEvalUpstream({
      eval: assessmentEval,
      enabledEvals: visible,
      runs: headRuns,
    }),
  }));
}
