import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored assessment status back as the enum, defaulting to invited. */
export function toAssessmentStatus(value: string): AssessmentStatus {
  return (
    Object.values(AssessmentStatus).find((entry) => entry === value) ??
    AssessmentStatus.Invited
  );
}

/** Read a stored repository status back as the enum, defaulting to provisioned. */
export function toAssessmentRepositoryStatus(
  value: string,
): AssessmentRepositoryStatus {
  return (
    Object.values(AssessmentRepositoryStatus).find(
      (entry) => entry === value,
    ) ?? AssessmentRepositoryStatus.Provisioned
  );
}
