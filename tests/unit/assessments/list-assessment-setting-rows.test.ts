import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { listAssessmentSettingRows } from "@/lib/helpers/assessments/list-assessment-setting-rows";
import type { RoleAssessmentSettings } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TAKE_HOME: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  expectedHours: 6,
  deadlineDays: 7,
  environment: AssessmentEnvironment.OwnHarness,
  enabledEvals: [AssessmentEval.Code, AssessmentEval.AiCollaboration],
};

const TIMED: RoleAssessmentSettings = {
  ...TAKE_HOME,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: 60,
  startWindowHours: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listAssessmentSettingRows", () => {
  test("reads a take-home as its effort, deadline, environment, evals, AI keys and follow-up", () => {
    expect(listAssessmentSettingRows(TAKE_HOME)).toEqual([
      { label: "Format", value: "Take-home · ~6h" },
      { label: "Deadline", value: "7 days" },
      { label: "Environment", value: "Their own machine, instrumented" },
      { label: "Evals", value: "Code, AI collaboration" },
      { label: "AI keys", value: "Off" },
      { label: "Follow-up", value: "Off" },
    ]);
  });

  test("reads a timed assessment as its limit and start window", () => {
    const rows = listAssessmentSettingRows(TIMED);

    expect(rows.slice(0, 2)).toEqual([
      { label: "Format", value: "Timed · 60 min" },
      { label: "Start window", value: "Before the invite expires" },
    ]);
  });

  test("names a set start window in days when it divides evenly", () => {
    const rows = listAssessmentSettingRows({ ...TIMED, startWindowHours: 48 });

    expect(rows[1]).toEqual({
      label: "Start window",
      value: "Within 2 days of accepting",
    });
  });

  test("says None when no eval is enabled", () => {
    const rows = listAssessmentSettingRows({ ...TAKE_HOME, enabledEvals: [] });

    expect(rows.find((row) => row.label === "Evals")?.value).toBe("None");
  });

  test("names the AI key providers and the per-candidate budget when keys are on", () => {
    const rows = listAssessmentSettingRows({
      ...TAKE_HOME,
      aiKeyProviders: [AiKeyProvider.Anthropic, AiKeyProvider.OpenAi],
      aiBudgetUsd: 25,
    });

    expect(rows.find((row) => row.label === "AI keys")?.value).toBe(
      "Anthropic, OpenAI · $25.00 per candidate",
    );
  });

  test("counts the follow-up questions and their window when the follow-up is on", () => {
    const rows = listAssessmentSettingRows({
      ...TAKE_HOME,
      followUp: {
        enabled: true,
        windowHours: 72,
        questions: [
          { prompt: "Walk us through the design.", suggestedMinutes: 3 },
          { prompt: "What would you change?", suggestedMinutes: 2 },
        ],
      },
    });

    expect(rows.at(-1)).toEqual({
      label: "Follow-up",
      value: "2 questions · answered within 3 days",
    });
  });
});
