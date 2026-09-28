import { describe, expect, test } from "vitest";
import { AssessmentSetupStep, RoleAssessmentSettingsOrigin } from "@/lib/enums/assessments";
import { readRoleAssessmentSettingsUrlState } from "@/lib/helpers/assessments/read-role-assessment-settings-url-state";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readRoleAssessmentSettingsUrlState", () => {
  test("defaults to the timing step, returning to the editor", () => {
    expect(readRoleAssessmentSettingsUrlState({})).toEqual({
      step: AssessmentSetupStep.Timing,
      from: RoleAssessmentSettingsOrigin.Editor,
    });
  });

  test("reads a step and origin it knows", () => {
    expect(readRoleAssessmentSettingsUrlState({ step: "follow_up", from: "role" })).toEqual({
      step: AssessmentSetupStep.FollowUp,
      from: RoleAssessmentSettingsOrigin.Role,
    });
  });

  test("falls back on unknown values", () => {
    expect(readRoleAssessmentSettingsUrlState({ step: "nope", from: "elsewhere" })).toEqual({
      step: AssessmentSetupStep.Timing,
      from: RoleAssessmentSettingsOrigin.Editor,
    });
  });

  test("falls back on the name step, which editing doesn't walk", () => {
    expect(readRoleAssessmentSettingsUrlState({ step: "name" }).step).toBe(
      AssessmentSetupStep.Timing,
    );
  });

  test("opens on the review step", () => {
    expect(readRoleAssessmentSettingsUrlState({ step: "review" }).step).toBe(
      AssessmentSetupStep.Review,
    );
  });
});
