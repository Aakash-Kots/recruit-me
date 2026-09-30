import {
  type AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import type { AssessmentEvalView } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only a completed run has a full report to walk through; the first in board
// order is the tile the viewer reads first anyway.
/** The eval the eval-review tour asks the viewer to open, or null when none has completed. */
export function findTourEval(
  evals: readonly AssessmentEvalView[],
): AssessmentEval | null {
  const completed = evals.find(
    (view) => view.run?.status === AssessmentEvalRunStatus.Completed,
  );
  return completed?.eval ?? null;
}
