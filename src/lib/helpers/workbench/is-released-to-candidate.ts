import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { AssessmentStatus } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Submitted is released even though it is not terminal: the candidate can no
// longer touch the work, so the mirror can open without letting them game it.
/** Whether the candidate may see their own workbench signals at this status. */
export function isReleasedToCandidate(status: AssessmentStatus): boolean {
  return (
    status === AssessmentStatus.Submitted ||
    ASSESSMENT_TERMINAL_STATUSES.includes(status)
  );
}
