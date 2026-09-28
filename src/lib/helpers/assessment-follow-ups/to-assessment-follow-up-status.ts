import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored follow-up status back as the enum, defaulting to pending. */
export function toAssessmentFollowUpStatus(
  value: string,
): AssessmentFollowUpStatus {
  return (
    Object.values(AssessmentFollowUpStatus).find((entry) => entry === value) ??
    AssessmentFollowUpStatus.Pending
  );
}
