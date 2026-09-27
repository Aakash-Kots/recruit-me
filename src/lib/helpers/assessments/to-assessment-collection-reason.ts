import { AssessmentCollectionReason } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Rows submitted before the column existed are null, and every one of them was
// the candidate's own submit.
/** Read a stored collection reason back as the enum, defaulting to a submit. */
export function toAssessmentCollectionReason(
  value: string | null,
): AssessmentCollectionReason {
  return (
    Object.values(AssessmentCollectionReason).find(
      (entry) => entry === value,
    ) ?? AssessmentCollectionReason.Submitted
  );
}
