import { addMilliseconds } from "date-fns";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import {
  AssessmentCollectionReason,
  AssessmentDeadlineJobDecision,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import type { ResolveDeadlineCollectionInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A row this job already collected is acted on again: a retry after the update
// committed but before the send landed must still send, and collect re-sends
// the same deduplicated events from the stored head.
/** Whether a woken deadline job should collect the work, and if not, why. */
export function resolveDeadlineCollection({
  status,
  format,
  collectionReason,
  rowDueAt,
  eventDueAt,
  now,
}: ResolveDeadlineCollectionInput): AssessmentDeadlineJobDecision {
  if (
    format !== AssessmentFormat.Timed ||
    rowDueAt === null ||
    rowDueAt.getTime() !== eventDueAt.getTime()
  ) {
    return AssessmentDeadlineJobDecision.Stale;
  }
  if (
    status === AssessmentStatus.Submitted &&
    collectionReason === AssessmentCollectionReason.TimeExpired
  ) {
    return AssessmentDeadlineJobDecision.Act;
  }
  if (status !== AssessmentStatus.InProgress) {
    return AssessmentDeadlineJobDecision.AlreadySettled;
  }
  if (
    !isDeadlinePassed({
      deadline: addMilliseconds(rowDueAt, ASSESSMENT_DEADLINE_GRACE_MS),
      now,
    })
  ) {
    return AssessmentDeadlineJobDecision.NotYetDue;
  }
  return AssessmentDeadlineJobDecision.Act;
}
