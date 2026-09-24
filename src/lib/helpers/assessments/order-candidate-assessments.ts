import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import type { AssessmentSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A submission awaiting review is not terminal, so it sorts with the live ones:
// both are what a recruiter opens a candidate's page to act on.
/** A candidate's assessments with the unfinished ones first, each group most recently updated first. */
export function orderCandidateAssessments(
  assessments: readonly AssessmentSummary[],
): AssessmentSummary[] {
  return assessments.toSorted((left, right) => {
    const isLeftClosed = ASSESSMENT_TERMINAL_STATUSES.includes(left.status);
    const isRightClosed = ASSESSMENT_TERMINAL_STATUSES.includes(right.status);
    if (isLeftClosed !== isRightClosed) return isLeftClosed ? 1 : -1;
    return right.updatedAt.getTime() - left.updatedAt.getTime();
  });
}
