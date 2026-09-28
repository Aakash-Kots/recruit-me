import { RoleAssessmentStatus } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored role assessment status back as the enum, defaulting to draft. */
export function toRoleAssessmentStatus(value: string): RoleAssessmentStatus {
  return (
    Object.values(RoleAssessmentStatus).find((entry) => entry === value) ??
    RoleAssessmentStatus.Draft
  );
}
