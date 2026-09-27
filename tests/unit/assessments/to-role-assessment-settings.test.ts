import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { toRoleAssessmentSettings } from "@/lib/helpers/assessments/to-role-assessment-settings";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TIMED_DRAFT: RoleAssessmentSettingsDraft = {
  ...toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS),
  format: AssessmentFormat.Timed,
  timeLimitMinutes: "150",
  startWindowHours: "",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toRoleAssessmentSettings", () => {
  test("round-trips saved settings through the draft", () => {
    expect(
      toRoleAssessmentSettings(toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS)),
    ).toEqual(ROLE_ASSESSMENT_DEFAULT_SETTINGS);
  });

  test("reads an empty timed field as null and derives the hours", () => {
    expect(toRoleAssessmentSettings(TIMED_DRAFT)).toMatchObject({
      format: AssessmentFormat.Timed,
      expectedHours: 3,
      timeLimitMinutes: 150,
      startWindowHours: null,
    });
  });

  test("reads a blank time limit as null so the schema can ask for one", () => {
    expect(
      toRoleAssessmentSettings({ ...TIMED_DRAFT, timeLimitMinutes: "  " }),
    ).toMatchObject({ timeLimitMinutes: null });
  });
});
