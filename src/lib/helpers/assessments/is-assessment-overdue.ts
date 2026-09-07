import { AssessmentStatus } from "@/lib/enums/assessments";
import type { AssessmentOverdueInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only an in-progress assessment can be overdue: before it starts there is no
// clock, and once it is submitted or closed the deadline no longer bites. The
// cron in 09 acts on exactly this predicate; until then it is display only.
/** Whether an in-progress assessment is past its due date. */
export function isAssessmentOverdue({
  status,
  dueAt,
  now,
}: AssessmentOverdueInput): boolean {
  return (
    status === AssessmentStatus.InProgress &&
    dueAt !== null &&
    dueAt.getTime() < now.getTime()
  );
}
