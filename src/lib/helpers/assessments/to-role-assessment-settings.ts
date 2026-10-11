import { normalizeRoleAssessmentSettings } from "@/lib/helpers/assessments/normalize-role-assessment-settings";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An empty timed field reads as null so the save schema can name it, rather
// than as zero, which it would refuse with a less useful message. A switched-off
// follow-up drops its blank questions, which nothing on screen could fix.
/** The settings a draft would save as, normalised the way the service stores them. */
export function toRoleAssessmentSettings(
  draft: RoleAssessmentSettingsDraft,
): RoleAssessmentSettings {
  return normalizeRoleAssessmentSettings({
    kind: draft.kind,
    codeTaskType: draft.codeTaskType,
    format: draft.format,
    expectedHours: Number(draft.expectedHours),
    deadlineDays: Number(draft.deadlineDays),
    timeLimitMinutes:
      draft.timeLimitMinutes.trim() === ""
        ? null
        : Number(draft.timeLimitMinutes),
    startWindowHours:
      draft.startWindowHours.trim() === ""
        ? null
        : Number(draft.startWindowHours),
    environment: draft.environment,
    enabledEvals: [...draft.enabledEvals],
    aiKeyProviders: [...draft.aiKeyProviders],
    aiBudgetUsd:
      draft.aiBudgetUsd.trim() === "" ? null : Number(draft.aiBudgetUsd),
    followUp: {
      enabled: draft.followUpEnabled,
      windowHours: Number(draft.followUpWindowHours),
      questions: draft.followUpQuestions
        .map((question) => ({
          prompt: question.prompt.trim(),
          suggestedMinutes: Number(question.suggestedMinutes),
        }))
        .filter(
          (question) => draft.followUpEnabled || question.prompt.length > 0,
        ),
    },
    rankingWeightPreset: draft.rankingWeightPreset,
  });
}
