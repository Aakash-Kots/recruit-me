import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import type { AssessmentFollowUpTransition } from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Expired is reachable from both open states: a pending follow-up expires at its
// due date, and a take never finished is closed once its time runs out.
const ALLOWED_TRANSITIONS: Record<
  AssessmentFollowUpStatus,
  readonly AssessmentFollowUpStatus[]
> = {
  [AssessmentFollowUpStatus.Pending]: [
    AssessmentFollowUpStatus.InProgress,
    AssessmentFollowUpStatus.Expired,
  ],
  [AssessmentFollowUpStatus.InProgress]: [
    AssessmentFollowUpStatus.Completed,
    AssessmentFollowUpStatus.Expired,
  ],
  [AssessmentFollowUpStatus.Completed]: [],
  [AssessmentFollowUpStatus.Expired]: [],
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Return the target status if the follow-up move is legal, or null if it is not. */
export function resolveFollowUpTransition({
  from,
  to,
}: AssessmentFollowUpTransition): AssessmentFollowUpStatus | null {
  return ALLOWED_TRANSITIONS[from].includes(to) ? to : null;
}
