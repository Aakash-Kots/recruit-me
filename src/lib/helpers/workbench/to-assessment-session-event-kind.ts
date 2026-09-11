import { AssessmentSessionEventKind } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored session event kind back as the enum, or null if it has drifted. */
export function toAssessmentSessionEventKind(
  value: string,
): AssessmentSessionEventKind | null {
  return (
    Object.values(AssessmentSessionEventKind).find((entry) => entry === value) ??
    null
  );
}
