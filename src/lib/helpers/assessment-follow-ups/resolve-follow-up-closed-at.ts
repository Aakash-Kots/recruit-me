import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { resolveFollowUpExpiresAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-expires-at";
import type { ResolveFollowUpClosedAtInput } from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An expired take is judged from when it was due to close in progress, since the
// expiry job may have run a little after that moment.
/** When a follow-up's take ends: when it finished, or when its time limit runs out. */
export function resolveFollowUpClosedAt({
  dueAt,
  startedAt,
  completedAt,
  totalSuggestedMinutes,
}: ResolveFollowUpClosedAtInput): Date {
  return (
    completedAt ??
    resolveFollowUpExpiresAt({
      status: AssessmentFollowUpStatus.InProgress,
      dueAt,
      startedAt,
      totalSuggestedMinutes,
    })
  );
}
