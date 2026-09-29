import { AssessmentStatus } from "@/lib/enums/assessments";
import type { AssessmentSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An invitation runs to its expiry and a timed attempt waiting to begin runs to
// its start-by; after that the only deadline left is the due time.
/** The deadline an assessment is working to at its current status, or null when it has none. */
export function toAssessmentDeadline(assessment: AssessmentSummary): Date | null {
  switch (assessment.status) {
    case AssessmentStatus.Invited:
      return assessment.invitationExpiresAt;
    case AssessmentStatus.Ready:
      return assessment.startBy;
    default:
      return assessment.dueAt;
  }
}
