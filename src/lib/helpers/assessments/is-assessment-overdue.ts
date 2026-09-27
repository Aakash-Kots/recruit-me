import {
  AssessmentClockState,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import type { IsAssessmentOverdueInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A timed row past its deadline is never overdue: inside the grace it is about
// to be collected or expired, and the job does that, not the candidate.
/** Whether an assessment reads as overdue: only a take-home past its due date. */
export function isAssessmentOverdue({
  format,
  clock,
}: IsAssessmentOverdueInput): boolean {
  return (
    format === AssessmentFormat.TakeHome &&
    clock === AssessmentClockState.DeadlinePassed
  );
}
