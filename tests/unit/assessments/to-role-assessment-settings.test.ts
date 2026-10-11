import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { RankingWeightPreset } from "@/lib/enums/ranking";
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

  test("round-trips a non-default ranking preset through the draft", () => {
    const settings = {
      ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      rankingWeightPreset: RankingWeightPreset.ShippingFocused,
    };

    expect(
      toRoleAssessmentSettings(toRoleAssessmentSettingsDraft(settings)),
    ).toEqual(settings);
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

describe("toRoleAssessmentSettings follow-up", () => {
  test("round-trips a follow-up through the draft", () => {
    const settings = {
      ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      followUp: {
        enabled: true,
        windowHours: 168,
        questions: [
          { prompt: "Walk us through your schema.", suggestedMinutes: 5 },
          { prompt: "What would you cut?", suggestedMinutes: 2 },
        ],
      },
    };

    expect(toRoleAssessmentSettings(toRoleAssessmentSettingsDraft(settings))).toEqual(
      settings,
    );
  });

  test("trims prompts and reads the numbers out of the draft's text", () => {
    expect(
      toRoleAssessmentSettings({
        ...TIMED_DRAFT,
        followUpEnabled: true,
        followUpWindowHours: "48",
        followUpQuestions: [
          { key: "q1", prompt: "  Why Postgres?  ", suggestedMinutes: "4" },
        ],
      }).followUp,
    ).toEqual({
      enabled: true,
      windowHours: 48,
      questions: [{ prompt: "Why Postgres?", suggestedMinutes: 4 }],
    });
  });

  test("drops blank questions from a switched-off follow-up", () => {
    expect(
      toRoleAssessmentSettings({
        ...TIMED_DRAFT,
        followUpEnabled: false,
        followUpQuestions: [
          { key: "q1", prompt: "  ", suggestedMinutes: "3" },
          { key: "q2", prompt: "Why Postgres?", suggestedMinutes: "4" },
        ],
      }).followUp.questions,
    ).toEqual([{ prompt: "Why Postgres?", suggestedMinutes: 4 }]);
  });

  test("keeps blank questions on a switched-on follow-up so the schema asks for them", () => {
    expect(
      toRoleAssessmentSettings({
        ...TIMED_DRAFT,
        followUpEnabled: true,
        followUpQuestions: [{ key: "q1", prompt: "", suggestedMinutes: "3" }],
      }).followUp.questions,
    ).toEqual([{ prompt: "", suggestedMinutes: 3 }]);
  });
});
