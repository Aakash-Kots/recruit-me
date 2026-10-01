import { AssessmentEnvironment } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are. A simulation
// stores no environment, so null passes through and fails every environment gate.
/** Read a stored environment back as the enum, defaulting to local. */
export function toAssessmentEnvironment(value: string): AssessmentEnvironment;
export function toAssessmentEnvironment(
  value: string | null,
): AssessmentEnvironment | null;
export function toAssessmentEnvironment(
  value: string | null,
): AssessmentEnvironment | null {
  if (value === null) {
    return null;
  }
  return (
    Object.values(AssessmentEnvironment).find((entry) => entry === value) ??
    AssessmentEnvironment.Local
  );
}
