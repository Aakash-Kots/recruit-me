import { AssessmentFormat } from "@/lib/enums/assessments";
import type { RoleAssessmentSettings } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MINUTES_PER_HOUR = 60;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A take-home keeps no timed fields and resets recording to its default, so a
// later switch to timed starts recorded; a timed one keeps a whole-hour
// `expectedHours` so lists and the copilot still read a number; and no AI
// providers means no AI budget.
/** The settings a role assessment is stored with, whatever was left in the fields its format ignores. */
export function normalizeRoleAssessmentSettings(
  settings: RoleAssessmentSettings,
): RoleAssessmentSettings {
  const aiBudgetUsd = settings.aiKeyProviders.length === 0 ? null : settings.aiBudgetUsd;
  if (settings.format !== AssessmentFormat.Timed) {
    return {
      ...settings,
      timeLimitMinutes: null,
      startWindowHours: null,
      screenRecordingRequired: true,
      aiBudgetUsd,
    };
  }
  return {
    ...settings,
    aiBudgetUsd,
    expectedHours:
      settings.timeLimitMinutes === null
        ? settings.expectedHours
        : Math.ceil(settings.timeLimitMinutes / MINUTES_PER_HOUR),
  };
}
