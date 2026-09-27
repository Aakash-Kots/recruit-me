import { AssessmentStatus } from "@/lib/enums/assessments";
import type { AssessmentTransition } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The whole state machine as data, so every legal and illegal edge is a test
// case. Cancelled is reachable from every non-terminal state; the terminal
// states (completed, declined, expired, cancelled) have no outgoing edges.
const ALLOWED_TRANSITIONS: Record<AssessmentStatus, readonly AssessmentStatus[]> =
  {
    [AssessmentStatus.Invited]: [
      AssessmentStatus.Accepted,
      AssessmentStatus.Declined,
      AssessmentStatus.Cancelled,
    ],
    [AssessmentStatus.Accepted]: [
      AssessmentStatus.InProgress,
      AssessmentStatus.Ready,
      AssessmentStatus.Expired,
      AssessmentStatus.Cancelled,
    ],
    [AssessmentStatus.Ready]: [
      AssessmentStatus.InProgress,
      AssessmentStatus.Expired,
      AssessmentStatus.Cancelled,
    ],
    [AssessmentStatus.InProgress]: [
      AssessmentStatus.Submitted,
      AssessmentStatus.Expired,
      AssessmentStatus.Cancelled,
    ],
    [AssessmentStatus.Submitted]: [
      AssessmentStatus.Completed,
      AssessmentStatus.Cancelled,
    ],
    [AssessmentStatus.Completed]: [],
    [AssessmentStatus.Declined]: [],
    [AssessmentStatus.Expired]: [],
    [AssessmentStatus.Cancelled]: [],
  };

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Return the target status if the move is legal, or null if it is not. */
export function resolveAssessmentTransition({
  from,
  to,
}: AssessmentTransition): AssessmentStatus | null {
  return ALLOWED_TRANSITIONS[from].includes(to) ? to : null;
}
