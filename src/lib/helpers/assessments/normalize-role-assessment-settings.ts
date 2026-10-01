import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import { AssessmentFormat, AssessmentKind } from "@/lib/enums/assessments";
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
// providers means no AI budget. A simulation drops everything that only a
// coding task has.
/** The settings a role assessment is stored with, whatever was left in the fields its kind or format ignores. */
export function normalizeRoleAssessmentSettings(
  settings: RoleAssessmentSettings,
): RoleAssessmentSettings {
  if (settings.kind === AssessmentKind.Simulation) {
    return {
      ...settings,
      format: AssessmentFormat.Timed,
      environment: null,
      screenRecordingRequired: false,
      aiKeyProviders: [],
      aiBudgetUsd: null,
      followUp: { ...settings.followUp, enabled: false, questions: [] },
      enabledEvals: settings.enabledEvals.filter((entry) =>
        ASSESSMENT_KIND_POLICIES[AssessmentKind.Simulation].evals.includes(
          entry,
        ),
      ),
      expectedHours:
        settings.timeLimitMinutes === null
          ? settings.expectedHours
          : Math.ceil(settings.timeLimitMinutes / MINUTES_PER_HOUR),
    };
  }
  const aiBudgetUsd =
    settings.aiKeyProviders.length === 0 ? null : settings.aiBudgetUsd;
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
