import { ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES } from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A timed format needs a limit, so switching to it seeds the default rather
// than leaving an empty field the save would refuse.
/** A settings draft switched to a format, keeping every value already entered. */
export function withAssessmentFormat(
  draft: RoleAssessmentSettingsDraft,
  format: AssessmentFormat,
): RoleAssessmentSettingsDraft {
  return {
    ...draft,
    format,
    timeLimitMinutes:
      format === AssessmentFormat.Timed && draft.timeLimitMinutes.trim() === ""
        ? String(ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES)
        : draft.timeLimitMinutes,
  };
}
