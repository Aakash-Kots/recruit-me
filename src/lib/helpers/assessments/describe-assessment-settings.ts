import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import { ASSESSMENT_ENVIRONMENT_LABELS } from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { isAssessmentScreenRecorded } from "@/lib/helpers/assessments/is-assessment-screen-recorded";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { RoleAssessmentSettings } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A timed assessment's hours and days are derived or unused, so its time budget
// is the limit and when it must be started.
/** How long a role assessment's work takes and how long a candidate has for it, in display order. */
export function describeAssessmentTimeBudget(
  settings: RoleAssessmentSettings,
): string[] {
  if (
    settings.format === AssessmentFormat.Timed &&
    settings.timeLimitMinutes !== null
  ) {
    return [
      `${settings.timeLimitMinutes} min timed`,
      settings.startWindowHours === null
        ? "start before invite expires"
        : `start within ${describeStartWindow(settings.startWindowHours)}`,
    ];
  }
  return [
    `~${settings.expectedHours}h`,
    pluralize(settings.deadlineDays, "day"),
  ];
}

/** A role assessment's time budget, any screen recording, where the candidate works, any AI key, then any recorded follow-up, in display order. */
export function describeAssessmentSettings(
  settings: RoleAssessmentSettings,
): string[] {
  return [
    ...describeAssessmentTimeBudget(settings),
    ...(isAssessmentScreenRecorded(settings)
      ? ["screen + audio recorded"]
      : []),
    settings.environment === null
      ? ASSESSMENT_KIND_POLICIES[settings.kind].label
      : ASSESSMENT_ENVIRONMENT_LABELS[settings.environment],
    ...(settings.aiKeyProviders.length > 0 && settings.aiBudgetUsd !== null
      ? [`${formatUsd(settings.aiBudgetUsd)} AI key`]
      : []),
    ...(settings.followUp.enabled
      ? [
          `follow-up · ${pluralize(settings.followUp.questions.length, "question")}`,
        ]
      : []),
  ];
}
