import { describe, expect, test } from "vitest";
import {
  ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES,
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import { withAssessmentFormat } from "@/lib/helpers/assessments/with-assessment-format";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TAKE_HOME_DRAFT = toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("withAssessmentFormat", () => {
  test("seeds the default time limit when switching an empty draft to timed", () => {
    expect(withAssessmentFormat(TAKE_HOME_DRAFT, AssessmentFormat.Timed)).toEqual({
      ...TAKE_HOME_DRAFT,
      format: AssessmentFormat.Timed,
      timeLimitMinutes: String(ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES),
    });
  });

  test("keeps a time limit already entered", () => {
    const draft = { ...TAKE_HOME_DRAFT, timeLimitMinutes: "45" };
    expect(withAssessmentFormat(draft, AssessmentFormat.Timed).timeLimitMinutes).toBe("45");
  });

  test("keeps the timed values when switching back to take-home", () => {
    const timedDraft = withAssessmentFormat(TAKE_HOME_DRAFT, AssessmentFormat.Timed);
    expect(withAssessmentFormat(timedDraft, AssessmentFormat.TakeHome)).toEqual({
      ...timedDraft,
      format: AssessmentFormat.TakeHome,
    });
  });
});
