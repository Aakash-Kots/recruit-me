import {
  AssessmentClockState,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { isDeadlineEnforced } from "@/lib/helpers/assessments/is-deadline-enforced";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import type { AssessmentClockInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Before Accept only the invitation's `expiresAt` can block; waiting on Start,
// `startBy` (a missed start reuses DeadlinePassed); otherwise only `dueAt` can.
/** Which deadline, if any, currently blocks this assessment's next move. */
export function resolveAssessmentClock({
  assessment,
  invitation,
  now,
}: AssessmentClockInput): AssessmentClockState {
  switch (assessment.status) {
    case AssessmentStatus.Invited:
      return invitation !== null &&
        isDeadlinePassed({ deadline: invitation.expiresAt, now })
        ? AssessmentClockState.InvitationExpired
        : AssessmentClockState.OnTime;

    case AssessmentStatus.Ready:
      return assessment.startBy !== null &&
        isDeadlinePassed({ deadline: assessment.startBy, now })
        ? AssessmentClockState.DeadlinePassed
        : AssessmentClockState.OnTime;

    case AssessmentStatus.Accepted:
    case AssessmentStatus.InProgress:
      return assessment.dueAt !== null &&
        isDeadlineEnforced({ dueAt: assessment.dueAt }) &&
        isDeadlinePassed({ deadline: assessment.dueAt, now })
        ? AssessmentClockState.DeadlinePassed
        : AssessmentClockState.OnTime;

    case AssessmentStatus.Submitted:
    case AssessmentStatus.Completed:
    case AssessmentStatus.Declined:
    case AssessmentStatus.Expired:
    case AssessmentStatus.Cancelled:
      return AssessmentClockState.OnTime;
  }
}
