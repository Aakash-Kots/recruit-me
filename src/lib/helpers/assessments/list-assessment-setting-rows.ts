import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { AI_KEY_PROVIDER_LABELS } from "@/lib/constants/ai-keys";
import { ASSESSMENT_ENVIRONMENT_LABELS } from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { AssessmentSettingRow } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A timed assessment's hours and days are derived or unused, so it reads as its
// limit and start window; a take-home reads as its effort and deadline.
function listTimeBudgetRows(settings: RoleAssessmentSettings): AssessmentSettingRow[] {
  if (settings.format === AssessmentFormat.Timed && settings.timeLimitMinutes !== null) {
    return [
      { label: "Format", value: `Timed · ${settings.timeLimitMinutes} min` },
      {
        label: "Start window",
        value:
          settings.startWindowHours === null
            ? "Before the invite expires"
            : `Within ${describeStartWindow(settings.startWindowHours)} of accepting`,
      },
    ];
  }
  return [
    { label: "Format", value: `Take-home · ~${settings.expectedHours}h` },
    { label: "Deadline", value: pluralize(settings.deadlineDays, "day") },
  ];
}

/** A role assessment's settings as labelled rows: time budget, environment, evals, AI keys, then follow-up. */
export function listAssessmentSettingRows(
  settings: RoleAssessmentSettings,
): AssessmentSettingRow[] {
  return [
    ...listTimeBudgetRows(settings),
    settings.environment === null
      ? { label: "Type", value: ASSESSMENT_KIND_POLICIES[settings.kind].label }
      : { label: "Environment", value: ASSESSMENT_ENVIRONMENT_LABELS[settings.environment] },
    {
      label: "Evals",
      value:
        settings.enabledEvals.length === 0
          ? "None"
          : settings.enabledEvals.map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label).join(", "),
    },
    {
      label: "AI keys",
      value:
        settings.aiKeyProviders.length === 0 || settings.aiBudgetUsd === null
          ? "Off"
          : `${settings.aiKeyProviders.map((entry) => AI_KEY_PROVIDER_LABELS[entry]).join(", ")} · ${formatUsd(settings.aiBudgetUsd)} per candidate`,
    },
    {
      label: "Follow-up",
      value: settings.followUp.enabled
        ? `${pluralize(settings.followUp.questions.length, "question")} · answered within ${describeStartWindow(settings.followUp.windowHours)}`
        : "Off",
    },
  ];
}
