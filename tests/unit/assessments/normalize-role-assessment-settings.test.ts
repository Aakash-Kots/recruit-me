import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { normalizeRoleAssessmentSettings } from "@/lib/helpers/assessments/normalize-role-assessment-settings";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeRoleAssessmentSettings", () => {
  test("drops the timed fields of a take-home", () => {
    expect(
      normalizeRoleAssessmentSettings({
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        timeLimitMinutes: 90,
        startWindowHours: 24,
        screenRecordingRequired: false,
      }),
    ).toEqual(ROLE_ASSESSMENT_DEFAULT_SETTINGS);
  });

  test("keeps a timed assessment's recording turned off", () => {
    expect(
      normalizeRoleAssessmentSettings({
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 90,
        screenRecordingRequired: false,
      }),
    ).toMatchObject({ screenRecordingRequired: false });
  });

  test("derives a timed assessment's expected hours from its limit, rounded up", () => {
    expect(
      normalizeRoleAssessmentSettings({
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        format: AssessmentFormat.Timed,
        expectedHours: 9,
        timeLimitMinutes: 61,
        startWindowHours: 24,
      }),
    ).toMatchObject({ expectedHours: 2, timeLimitMinutes: 61, startWindowHours: 24 });
  });

  test("keeps the typed hours of a timed assessment with no limit yet", () => {
    expect(
      normalizeRoleAssessmentSettings({
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        format: AssessmentFormat.Timed,
        expectedHours: 3,
      }),
    ).toMatchObject({ expectedHours: 3, timeLimitMinutes: null });
  });

  test("drops the AI budget when no provider is given", () => {
    expect(
      normalizeRoleAssessmentSettings({
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        aiBudgetUsd: 25,
      }),
    ).toMatchObject({ aiKeyProviders: [], aiBudgetUsd: null });
  });

  test("keeps the AI budget alongside its providers", () => {
    expect(
      normalizeRoleAssessmentSettings({
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        aiKeyProviders: [AiKeyProvider.Anthropic],
        aiBudgetUsd: 25,
      }),
    ).toMatchObject({ aiKeyProviders: [AiKeyProvider.Anthropic], aiBudgetUsd: 25 });
  });
});
