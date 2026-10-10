import { ASSESSMENT_EVAL_STATUS_SORT_ORDER } from "@/lib/constants/assessment-evals";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  BriefCohortSortKey,
} from "@/lib/enums/assessment-evals";
import type {
  BriefCohortRow,
  SortCohortRowsInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Lower sorts first: every level (highest first), then runs in calibration, then
// each status with no level in the shared order, then "Not run", then "Off" last.
/** Where one row's cell for an eval sorts under that eval, as a single comparable number. */
function toEvalSortRank(
  row: BriefCohortRow,
  assessmentEval: AssessmentEval,
): number {
  const cell = row.cells.find((entry) => entry.eval === assessmentEval);
  if (cell === undefined || !cell.isVisible) {
    return ASSESSMENT_EVAL_STATUS_SORT_ORDER.length + 2;
  }
  if (cell.run === null) return ASSESSMENT_EVAL_STATUS_SORT_ORDER.length + 1;
  if (cell.run.status !== AssessmentEvalRunStatus.Completed) {
    return ASSESSMENT_EVAL_STATUS_SORT_ORDER.indexOf(cell.run.status) + 1;
  }
  return cell.run.isInCalibration ? 0 : -cell.run.level;
}

/** Cohort rows in the table's sort, ties broken newest collected first; the input is not changed. */
export function sortCohortRows({
  rows,
  sort,
}: SortCohortRowsInput): BriefCohortRow[] {
  const collectedTime = (row: BriefCohortRow) =>
    row.assessment.milestones.submittedAt?.getTime() ?? 0;

  return rows.toSorted((left, right) => {
    const newestFirst = collectedTime(right) - collectedTime(left);
    switch (sort.key) {
      case BriefCohortSortKey.Collected:
        return newestFirst;
      case BriefCohortSortKey.Name:
        return (
          left.assessment.candidateName.localeCompare(
            right.assessment.candidateName,
          ) || newestFirst
        );
      case BriefCohortSortKey.Eval:
        return (
          toEvalSortRank(left, sort.eval) - toEvalSortRank(right, sort.eval) ||
          newestFirst
        );
    }
  });
}
