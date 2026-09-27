import { AssessmentBriefStatus } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored brief status back as the enum, defaulting to draft. */
export function toAssessmentBriefStatus(value: string): AssessmentBriefStatus {
  return (
    Object.values(AssessmentBriefStatus).find((entry) => entry === value) ??
    AssessmentBriefStatus.Draft
  );
}
