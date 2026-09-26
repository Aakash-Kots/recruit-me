import { AssessmentFormat } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored format back as the enum, defaulting to take-home. */
export function toAssessmentFormat(value: string): AssessmentFormat {
  return (
    Object.values(AssessmentFormat).find((entry) => entry === value) ??
    AssessmentFormat.TakeHome
  );
}
