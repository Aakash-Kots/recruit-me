import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import { AssessmentEnvironment, AssessmentFormat } from "@/lib/enums/assessments";
import {
  describeAssessmentSettings,
  describeAssessmentTimeBudget,
} from "@/lib/helpers/assessments/describe-assessment-settings";
import type { RoleAssessmentSettings } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TAKE_HOME: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  expectedHours: 6,
  deadlineDays: 7,
  environment: AssessmentEnvironment.Workbench,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeAssessmentSettings", () => {
  test("lists hours, days and environment", () => {
    expect(describeAssessmentSettings(TAKE_HOME)).toEqual([
      "~6h",
      "7 days",
      "Browser workbench",
    ]);
  });

  test("names the candidate's own machine for local assessments", () => {
    const settings = describeAssessmentSettings({
      ...TAKE_HOME,
      environment: AssessmentEnvironment.Local,
    });

    expect(settings[2]).toBe("Their own machine");
  });

  test("counts the follow-up questions when the follow-up is on", () => {
    expect(
      describeAssessmentSettings({
        ...TAKE_HOME,
        followUp: {
          enabled: true,
          windowHours: 72,
          questions: [
            { prompt: "Why Postgres?", suggestedMinutes: 3 },
            { prompt: "What would you cut?", suggestedMinutes: 2 },
          ],
        },
      }),
    ).toEqual(["~6h", "7 days", "Browser workbench", "follow-up · 2 questions"]);
  });

  test("notes the AI key budget before the follow-up when keys are on", () => {
    expect(
      describeAssessmentSettings({
        ...TAKE_HOME,
        aiKeyProviders: [AiKeyProvider.Anthropic],
        aiBudgetUsd: 10,
      }),
    ).toEqual(["~6h", "7 days", "Browser workbench", "$10.00 AI key"]);
  });

  test("notes the recording on a timed assessment that records", () => {
    expect(
      describeAssessmentSettings({
        ...TAKE_HOME,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 90,
        startWindowHours: 72,
      }),
    ).toEqual(["90 min timed", "start within 3 days", "screen + audio recorded", "Browser workbench"]);
  });

  test("leaves the recording out when a timed assessment does not record", () => {
    expect(
      describeAssessmentSettings({
        ...TAKE_HOME,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 90,
        startWindowHours: 72,
        screenRecordingRequired: false,
      }),
    ).not.toContain("screen + audio recorded");
  });

  test("leaves the recording out of a take-home", () => {
    expect(describeAssessmentSettings(TAKE_HOME)).not.toContain("screen + audio recorded");
  });
});

describe("describeAssessmentTimeBudget", () => {
  test("uses the singular for one day", () => {
    expect(describeAssessmentTimeBudget({ ...TAKE_HOME, deadlineDays: 1 })).toEqual([
      "~6h",
      "1 day",
    ]);
  });

  test("states a timed limit and start window in place of hours and days", () => {
    expect(
      describeAssessmentTimeBudget({
        ...TAKE_HOME,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 90,
        startWindowHours: 72,
      }),
    ).toEqual(["90 min timed", "start within 3 days"]);
  });

  test("falls back to the invitation expiry when a timed one has no window", () => {
    expect(
      describeAssessmentTimeBudget({
        ...TAKE_HOME,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 60,
        startWindowHours: null,
      }),
    ).toEqual(["60 min timed", "start before invite expires"]);
  });
});
