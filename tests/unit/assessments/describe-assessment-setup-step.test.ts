import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentSetupStep,
  CodeTaskType,
} from "@/lib/enums/assessments";
import { RankingWeightPreset } from "@/lib/enums/ranking";
import { describeAssessmentSetupStep } from "@/lib/helpers/assessments/describe-assessment-setup-step";
import type { RoleAssessmentSettings } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TAKE_HOME: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  expectedHours: 4,
  deadlineDays: 7,
  environment: AssessmentEnvironment.OwnHarness,
};

const TIMED: RoleAssessmentSettings = {
  ...TAKE_HOME,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: 90,
  startWindowHours: 48,
};

const WITH_FOLLOW_UP: RoleAssessmentSettings = {
  ...TAKE_HOME,
  followUp: {
    enabled: true,
    windowHours: 72,
    questions: [
      { prompt: "Walk us through the trade-offs.", suggestedMinutes: 3 },
      {
        prompt: "What would you change with another day?",
        suggestedMinutes: 2,
      },
    ],
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeAssessmentSetupStep", () => {
  test("names the trimmed title, or nothing when it is blank", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Name,
        settings: TAKE_HOME,
        title: "  Rate limiter  ",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("Rate limiter");
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Name,
        settings: TAKE_HOME,
        title: " ",
        exercise: null,
        successCriteria: [],
      }),
    ).toBeNull();
  });

  test("labels the format", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Format,
        settings: TIMED,
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("Timed");
  });

  test("describes a take-home's time budget", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Timing,
        settings: TAKE_HOME,
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("~4h · 7 days");
  });

  test("describes a timed assessment's clock and start window", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Timing,
        settings: TIMED,
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("90 min timed · start within 2 days");
  });

  test("uses the short environment label", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Environment,
        settings: TAKE_HOME,
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("Own harness");
  });

  test("counts the enabled evals that can be toggled", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Evals,
        settings: TAKE_HOME,
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("2 evals · Balanced");
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Evals,
        settings: { ...TAKE_HOME, enabledEvals: [AssessmentEval.Code] },
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("1 eval · Balanced");
  });

  test("names the ranking preset a coding task is set to", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Evals,
        settings: {
          ...TAKE_HOME,
          rankingWeightPreset: RankingWeightPreset.SeniorOwnership,
        },
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("2 evals · Senior / ownership");
  });

  test("says when no evals are on", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.Evals,
        settings: { ...TAKE_HOME, enabledEvals: [] },
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("No evals · Balanced");
  });

  test("says AI keys are off, or names the providers and the budget", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.AiKeys,
        settings: TAKE_HOME,
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("Off");
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.AiKeys,
        settings: {
          ...TAKE_HOME,
          aiKeyProviders: [AiKeyProvider.Anthropic],
          aiBudgetUsd: 10,
        },
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("Anthropic · $10.00 each");
  });

  test("says the follow-up is off, or counts its questions and window", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.FollowUp,
        settings: TAKE_HOME,
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("Off");
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.FollowUp,
        settings: WITH_FOLLOW_UP,
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("2 questions · within 3 days");
  });

  test("labels the task type, reading a missing one as General", () => {
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.TaskType,
        settings: { ...TAKE_HOME, codeTaskType: CodeTaskType.BugFix },
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("Fix a bug");
    expect(
      describeAssessmentSetupStep({
        step: AssessmentSetupStep.TaskType,
        settings: { ...TAKE_HOME, codeTaskType: null },
        title: "",
        exercise: null,
        successCriteria: [],
      }),
    ).toBe("General");
  });

  test.each([AssessmentSetupStep.Review, AssessmentSetupStep.Reference])(
    "has nothing to report for the %s step",
    (step) => {
      expect(
        describeAssessmentSetupStep({
          step,
          settings: TAKE_HOME,
          title: "x",
          exercise: null,
          successCriteria: [],
        }),
      ).toBeNull();
    },
  );
});
