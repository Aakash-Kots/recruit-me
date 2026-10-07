import { AssessmentFormat, AssessmentKind } from "@/lib/enums/assessments";
import type { RoleAssessmentSettings } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether an attempt given with these settings records the candidate's screen and audio. */
export function isAssessmentScreenRecorded(
  settings: RoleAssessmentSettings,
): boolean {
  return (
    settings.kind === AssessmentKind.Code &&
    settings.format === AssessmentFormat.Timed
  );
}
