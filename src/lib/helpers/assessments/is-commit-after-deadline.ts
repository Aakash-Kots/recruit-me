import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import type { IsCommitAfterDeadlineInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Judged by when the server received the push, never by the commit's own dates,
// which the author sets. No grace: a push inside it is collected, but still late.
/** Whether a push the server received counts as after a timed deadline. */
export function isCommitAfterDeadline({
  timedDueAt,
  receivedAt,
}: IsCommitAfterDeadlineInput): boolean {
  if (timedDueAt === null || receivedAt === null) return false;
  return isDeadlinePassed({ deadline: new Date(timedDueAt), now: receivedAt });
}
