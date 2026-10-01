import { describe, expect, test } from "vitest";
import {
  AssessmentKind,
  AssessmentSetupStep,
  RoleAssessmentSettingsOrigin,
} from "@/lib/enums/assessments";
import { readRoleAssessmentSettingsUrlState } from "@/lib/helpers/assessments/read-role-assessment-settings-url-state";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readRoleAssessmentSettingsUrlState", () => {
  test("defaults to the timing step, returning to the editor", () => {
    expect(
      readRoleAssessmentSettingsUrlState({ kind: AssessmentKind.Code }),
    ).toEqual({
      step: AssessmentSetupStep.Timing,
      from: RoleAssessmentSettingsOrigin.Editor,
    });
  });

  test("reads a step and origin it knows", () => {
    expect(
      readRoleAssessmentSettingsUrlState({
        kind: AssessmentKind.Code,
        step: "follow_up",
        from: "role",
      }),
    ).toEqual({
      step: AssessmentSetupStep.FollowUp,
      from: RoleAssessmentSettingsOrigin.Role,
    });
  });

  test("falls back on unknown values", () => {
    expect(
      readRoleAssessmentSettingsUrlState({
        kind: AssessmentKind.Code,
        step: "nope",
        from: "elsewhere",
      }),
    ).toEqual({
      step: AssessmentSetupStep.Timing,
      from: RoleAssessmentSettingsOrigin.Editor,
    });
  });

  test("falls back on the name step, which editing doesn't walk", () => {
    expect(
      readRoleAssessmentSettingsUrlState({
        kind: AssessmentKind.Code,
        step: "name",
      }).step,
    ).toBe(AssessmentSetupStep.Timing);
  });

  test("falls back on a coding-task step a job simulation doesn't have", () => {
    expect(
      readRoleAssessmentSettingsUrlState({
        kind: AssessmentKind.Simulation,
        step: "environment",
      }).step,
    ).toBe(AssessmentSetupStep.Timing);
  });

  test("opens on the review step", () => {
    expect(
      readRoleAssessmentSettingsUrlState({
        kind: AssessmentKind.Code,
        step: "review",
      }).step,
    ).toBe(AssessmentSetupStep.Review);
  });
});
