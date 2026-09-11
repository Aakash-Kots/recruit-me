import { AssessmentEnvironment } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored environment back as the enum, defaulting to local. */
export function toAssessmentEnvironment(value: string): AssessmentEnvironment {
  return (
    Object.values(AssessmentEnvironment).find((entry) => entry === value) ??
    AssessmentEnvironment.Local
  );
}
