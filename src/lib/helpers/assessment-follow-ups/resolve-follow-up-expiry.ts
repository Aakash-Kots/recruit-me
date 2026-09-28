import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentDeadlineJobDecision } from "@/lib/enums/assessments";
import { resolveFollowUpExpiresAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-expires-at";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import type {
  FollowUpExpiryResolution,
  ResolveFollowUpExpiryInput,
} from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OPEN_STATUSES: readonly AssessmentFollowUpStatus[] = [
  AssessmentFollowUpStatus.Pending,
  AssessmentFollowUpStatus.InProgress,
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A take that began since the job was scheduled pushes the close out, so the
// moment is returned alongside the decision for the job to sleep until.
/** Whether a woken expiry job should close the follow-up now, and when it closes. */
export function resolveFollowUpExpiry({
  now,
  ...row
}: ResolveFollowUpExpiryInput): FollowUpExpiryResolution {
  const expiresAt = resolveFollowUpExpiresAt(row);
  if (!OPEN_STATUSES.includes(row.status)) {
    return {
      decision: AssessmentDeadlineJobDecision.AlreadySettled,
      expiresAt,
    };
  }
  if (!isDeadlinePassed({ deadline: expiresAt, now })) {
    return { decision: AssessmentDeadlineJobDecision.NotYetDue, expiresAt };
  }
  return { decision: AssessmentDeadlineJobDecision.Act, expiresAt };
}
