import { ASSESSMENT_DEFAULT_ENVIRONMENT } from "@/lib/constants/assessments";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Saved settings as the settings fields hold them, numbers as strings and nulls as empty. */
export function toRoleAssessmentSettingsDraft(
  settings: RoleAssessmentSettings,
): RoleAssessmentSettingsDraft {
  return {
    kind: settings.kind,
    codeTaskType: settings.codeTaskType,
    format: settings.format,
    expectedHours: String(settings.expectedHours),
    deadlineDays: String(settings.deadlineDays),
    timeLimitMinutes:
      settings.timeLimitMinutes === null
        ? ""
        : String(settings.timeLimitMinutes),
    startWindowHours:
      settings.startWindowHours === null
        ? ""
        : String(settings.startWindowHours),
    environment: settings.environment ?? ASSESSMENT_DEFAULT_ENVIRONMENT,
    enabledEvals: settings.enabledEvals,
    aiKeyProviders: settings.aiKeyProviders,
    aiBudgetUsd:
      settings.aiBudgetUsd === null ? "" : String(settings.aiBudgetUsd),
    followUpEnabled: settings.followUp.enabled,
    followUpWindowHours: String(settings.followUp.windowHours),
    followUpQuestions: settings.followUp.questions.map((question) => ({
      key: crypto.randomUUID(),
      prompt: question.prompt,
      suggestedMinutes: String(question.suggestedMinutes),
    })),
    rankingWeightPreset: settings.rankingWeightPreset,
  };
}
