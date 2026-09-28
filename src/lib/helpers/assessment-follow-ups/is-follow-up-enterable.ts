import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type { IsFollowUpEnterableInput } from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pending follow-up is entered only after consent; a take under way is always
// re-enterable. A completed or cancelled attempt closed its follow-up already.
/** Whether a candidate may open their follow-up surface now. */
export function isFollowUpEnterable({
  assessmentStatus,
  followUp,
}: IsFollowUpEnterableInput): boolean {
  if (assessmentStatus !== AssessmentStatus.Submitted || followUp === null) {
    return false;
  }
  switch (followUp.status) {
    case AssessmentFollowUpStatus.Pending:
      return followUp.consentedAt !== null;
    case AssessmentFollowUpStatus.InProgress:
      return true;
    case AssessmentFollowUpStatus.Completed:
    case AssessmentFollowUpStatus.Expired:
      return false;
  }
}
