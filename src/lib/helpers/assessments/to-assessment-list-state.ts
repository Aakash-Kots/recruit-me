import { AssessmentListState } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A hand-edited or repeated `?state=` falls back to the default tab rather
// than rendering a list that matches neither.
/** Read the assessments list's `state` search param as the enum, defaulting to open. */
export function toAssessmentListState(
  value: string | string[] | undefined,
): AssessmentListState {
  return value === AssessmentListState.Closed
    ? AssessmentListState.Closed
    : AssessmentListState.Open;
}
