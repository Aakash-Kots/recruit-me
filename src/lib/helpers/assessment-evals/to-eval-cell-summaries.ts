import { EVAL_DISTRIBUTION_LEVEL_BUCKETS } from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  EvalDistributionBucket,
} from "@/lib/enums/assessment-evals";
import { isEvalPromptStale } from "@/lib/helpers/assessment-evals/is-eval-prompt-stale";
import { toEvalDistributionBucket } from "@/lib/helpers/assessment-evals/to-eval-distribution-bucket";
import type {
  EvalCellSummary,
  EvalRunLevelRecord,
  EvalRunState,
  ToEvalCellSummariesInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The level is read through the distribution bucket, so a completed run with no
// whole level 1–5 reads as failed in a cell exactly as it counts in a chart.
/** One stored run reduced to the state a cohort cell draws. */
function toEvalRunState(run: EvalRunLevelRecord): EvalRunState {
  if (run.status !== AssessmentEvalRunStatus.Completed)
    return { status: run.status };
  const bucket = toEvalDistributionBucket(run);
  if (bucket === EvalDistributionBucket.InCalibration) {
    return {
      status: AssessmentEvalRunStatus.Completed,
      isInCalibration: true,
      isPromptStale: isEvalPromptStale(run),
    };
  }
  const levelIndex = EVAL_DISTRIBUTION_LEVEL_BUCKETS.indexOf(bucket);
  if (levelIndex === -1) return { status: AssessmentEvalRunStatus.Failed };
  return {
    status: AssessmentEvalRunStatus.Completed,
    isInCalibration: false,
    level: levelIndex + 1,
    isPromptStale: isEvalPromptStale(run),
  };
}

// The listAssessmentEvalTiles rule per cell: a visible eval with no row reads "Not
// run", a run for an eval that isn't visible is ignored, and the columns set the order.
/** One cell per table column for a collected assessment: off, not run, or its run's state. */
export function toEvalCellSummaries({
  columns,
  visible,
  runs,
}: ToEvalCellSummariesInput): EvalCellSummary[] {
  return columns.map((assessmentEval) => {
    if (!visible.includes(assessmentEval)) {
      return { eval: assessmentEval, isVisible: false, run: null };
    }
    const run = runs.find((entry) => entry.eval === assessmentEval);
    return {
      eval: assessmentEval,
      isVisible: true,
      run: run === undefined ? null : toEvalRunState(run),
    };
  });
}
