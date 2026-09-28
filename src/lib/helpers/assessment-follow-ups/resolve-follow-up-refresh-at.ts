import { addMilliseconds } from "date-fns";
import { ASSESSMENT_BOUNDARY_POLL_MS } from "@/lib/constants/assessments";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import type { ResolveFollowUpRefreshAtInput } from "@/lib/types/assessment-follow-ups";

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

// Past the close the expiry job may still be finishing, so the answer becomes a
// short poll that ends once the follow-up is no longer open.
/** The next instant an open follow-up's card is due to change, or null if it never will. */
export function resolveFollowUpRefreshAt({
  followUp,
  now,
}: ResolveFollowUpRefreshAtInput): Date | null {
  if (followUp === null || !OPEN_STATUSES.includes(followUp.status)) {
    return null;
  }
  return now < followUp.expiresAt
    ? followUp.expiresAt
    : addMilliseconds(now, ASSESSMENT_BOUNDARY_POLL_MS);
}
