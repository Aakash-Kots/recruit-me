import { addMinutes, max } from "date-fns";
import { ASSESSMENT_FOLLOW_UP_TAKE_LIMIT_MULTIPLIER } from "@/lib/constants/assessment-follow-ups";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import type { ResolveFollowUpExpiresAtInput } from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The due date is a start-by: a take begun before it keeps its full time limit,
// so one started a minute before the deadline is not cut off mid-answer.
/** The moment an open follow-up closes: its due date, or a started take's time limit if later. */
export function resolveFollowUpExpiresAt({
  status,
  dueAt,
  startedAt,
  totalSuggestedMinutes,
}: ResolveFollowUpExpiresAtInput): Date {
  if (status !== AssessmentFollowUpStatus.InProgress || startedAt === null) {
    return dueAt;
  }
  const takeLimitMinutes =
    totalSuggestedMinutes * ASSESSMENT_FOLLOW_UP_TAKE_LIMIT_MULTIPLIER;
  return max([dueAt, addMinutes(startedAt, takeLimitMinutes)]);
}
