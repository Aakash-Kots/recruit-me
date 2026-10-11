import { describe, expect, test } from "vitest";
import {
  ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS,
  ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS,
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { RankingWeightPreset } from "@/lib/enums/ranking";
import { roleAssessmentSettingsSchema, updateRoleAssessmentContentSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONTENT = {
  organizationId: "org-1",
  roleAssessmentId: "ra-1",
  title: "Build a rate limiter",
  body: "",
  stackTags: ["typescript"],
  templateRepositoryFullName: null,
};

const FOLLOW_UP_QUESTION = { prompt: "Walk us through your schema.", suggestedMinutes: 5 };

const FOLLOW_UP_SETTINGS = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  followUp: { enabled: true, windowHours: 72, questions: [FOLLOW_UP_QUESTION] },
};

const TIMED_SETTINGS = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: 90,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("updateRoleAssessmentContentSchema", () => {
  test("accepts a draft with nothing written yet", () => {
    expect(updateRoleAssessmentContentSchema.safeParse(CONTENT).success).toBe(true);
  });

  test("accepts the repository names GitHub allows", () => {
    for (const fullName of [
      "acme/take-home",
      "acme/foo.github.io",
      "acme/foo_bar",
    ]) {
      expect(
        updateRoleAssessmentContentSchema.safeParse({
          ...CONTENT,
          templateRepositoryFullName: fullName,
        }).success,
      ).toBe(true);
    }
  });

  test("refuses anything that is not owner/name", () => {
    for (const fullName of [
      "acme",
      "acme/",
      "/repo",
      "acme/x/y",
      "https://github.com/acme/x",
      "acme/x y",
    ]) {
      expect(
        updateRoleAssessmentContentSchema.safeParse({
          ...CONTENT,
          templateRepositoryFullName: fullName,
        }).success,
      ).toBe(false);
    }
  });
});

describe("roleAssessmentSettingsSchema", () => {
  test("accepts the default take-home settings", () => {
    expect(
      roleAssessmentSettingsSchema.safeParse(ROLE_ASSESSMENT_DEFAULT_SETTINGS).success,
    ).toBe(true);
  });

  test("refuses expectations outside their range", () => {
    for (const patch of [{ expectedHours: 0 }, { expectedHours: 41 }, { deadlineDays: 0 }]) {
      expect(
        roleAssessmentSettingsSchema.safeParse({ ...ROLE_ASSESSMENT_DEFAULT_SETTINGS, ...patch })
          .success,
      ).toBe(false);
    }
  });

  test("reads settings saved without a ranking preset as balanced", () => {
    const { rankingWeightPreset: _omitted, ...withoutPreset } =
      ROLE_ASSESSMENT_DEFAULT_SETTINGS;

    expect(
      roleAssessmentSettingsSchema.parse(withoutPreset).rankingWeightPreset,
    ).toBe(RankingWeightPreset.Balanced);
  });

  test("refuses an eval listed twice", () => {
    const [firstEval] = ROLE_ASSESSMENT_DEFAULT_SETTINGS.enabledEvals;

    expect(
      roleAssessmentSettingsSchema.safeParse({
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        enabledEvals: [firstEval, firstEval],
      }).success,
    ).toBe(false);
  });
});

describe("roleAssessmentSettingsSchema timed format", () => {
  test("accepts a timed assessment with a limit and no start window", () => {
    expect(roleAssessmentSettingsSchema.safeParse(TIMED_SETTINGS).success).toBe(true);
  });

  test("asks for a time limit on a timed assessment without one", () => {
    const result = roleAssessmentSettingsSchema.safeParse({
      ...TIMED_SETTINGS,
      timeLimitMinutes: null,
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["timeLimitMinutes"],
    ]);
  });

  test.each([
    [29, false],
    [30, true],
    [240, true],
    [241, false],
  ])("a %i-minute limit parses: %s", (timeLimitMinutes, isValid) => {
    expect(
      roleAssessmentSettingsSchema.safeParse({ ...TIMED_SETTINGS, timeLimitMinutes })
        .success,
    ).toBe(isValid);
  });

  test.each([
    [0, false],
    [1, true],
    [168, true],
    [169, false],
  ])("a %i-hour start window parses: %s", (startWindowHours, isValid) => {
    expect(
      roleAssessmentSettingsSchema.safeParse({ ...TIMED_SETTINGS, startWindowHours })
        .success,
    ).toBe(isValid);
  });
});

describe("roleAssessmentSettingsSchema follow-up", () => {
  test("accepts a follow-up with one question", () => {
    expect(roleAssessmentSettingsSchema.safeParse(FOLLOW_UP_SETTINGS).success).toBe(true);
  });

  test("accepts a follow-up that is off with no questions", () => {
    expect(
      roleAssessmentSettingsSchema.safeParse({
        ...FOLLOW_UP_SETTINGS,
        followUp: { ...FOLLOW_UP_SETTINGS.followUp, enabled: false, questions: [] },
      }).success,
    ).toBe(true);
  });

  test("asks for a question when the follow-up is on without one", () => {
    const result = roleAssessmentSettingsSchema.safeParse({
      ...FOLLOW_UP_SETTINGS,
      followUp: { ...FOLLOW_UP_SETTINGS.followUp, questions: [] },
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["followUp", "questions"],
    ]);
  });

  test("refuses more questions than the cap", () => {
    expect(
      roleAssessmentSettingsSchema.safeParse({
        ...FOLLOW_UP_SETTINGS,
        followUp: {
          ...FOLLOW_UP_SETTINGS.followUp,
          questions: Array.from(
            { length: ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS + 1 },
            () => FOLLOW_UP_QUESTION,
          ),
        },
      }).success,
    ).toBe(false);
  });

  test.each([
    ["", false],
    ["   ", false],
    ["x".repeat(ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS), true],
    ["x".repeat(ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS + 1), false],
  ])("a question of %j parses: %s", (prompt, isValid) => {
    expect(
      roleAssessmentSettingsSchema.safeParse({
        ...FOLLOW_UP_SETTINGS,
        followUp: {
          ...FOLLOW_UP_SETTINGS.followUp,
          questions: [{ ...FOLLOW_UP_QUESTION, prompt }],
        },
      }).success,
    ).toBe(isValid);
  });

  test.each([
    [23, false],
    [24, true],
    [336, true],
    [337, false],
  ])("a %i-hour window parses: %s", (windowHours, isValid) => {
    expect(
      roleAssessmentSettingsSchema.safeParse({
        ...FOLLOW_UP_SETTINGS,
        followUp: { ...FOLLOW_UP_SETTINGS.followUp, windowHours },
      }).success,
    ).toBe(isValid);
  });

  test.each([
    [0, false],
    [1, true],
    [30, true],
    [31, false],
    [2.5, false],
  ])("a %s-minute suggestion parses: %s", (suggestedMinutes, isValid) => {
    expect(
      roleAssessmentSettingsSchema.safeParse({
        ...FOLLOW_UP_SETTINGS,
        followUp: {
          ...FOLLOW_UP_SETTINGS.followUp,
          questions: [{ ...FOLLOW_UP_QUESTION, suggestedMinutes }],
        },
      }).success,
    ).toBe(isValid);
  });
});
