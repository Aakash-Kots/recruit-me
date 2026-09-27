import { addMilliseconds } from "date-fns";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import {
  AssessmentDeadlineJobDecision,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import type { ResolveUnstartedExpiryInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `accepted` too: a row whose provisioning never finished has no Start to wait for.
const UNSTARTED_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Accepted,
  AssessmentStatus.Ready,
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The grace lets a Start that passed its window check at request time finish its
// GitHub upgrade and transition before expiry acts.
/** Whether a woken start-window job should expire an unstarted row, and if not, why. */
export function resolveUnstartedExpiry({
  status,
  format,
  rowStartBy,
  eventStartBy,
  now,
}: ResolveUnstartedExpiryInput): AssessmentDeadlineJobDecision {
  if (
    format !== AssessmentFormat.Timed ||
    rowStartBy === null ||
    rowStartBy.getTime() !== eventStartBy.getTime()
  ) {
    return AssessmentDeadlineJobDecision.Stale;
  }
  if (!UNSTARTED_STATUSES.includes(status)) {
    return AssessmentDeadlineJobDecision.AlreadySettled;
  }
  if (
    !isDeadlinePassed({
      deadline: addMilliseconds(rowStartBy, ASSESSMENT_DEADLINE_GRACE_MS),
      now,
    })
  ) {
    return AssessmentDeadlineJobDecision.NotYetDue;
  }
  return AssessmentDeadlineJobDecision.Act;
}
