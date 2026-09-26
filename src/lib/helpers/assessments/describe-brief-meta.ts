import { ASSESSMENT_ENVIRONMENT_LABELS } from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A timed brief's hours and days are derived or unused, so its time budget is
// the limit and when it must be started.
function describeTimeBudget(brief: AssessmentBriefSummary): string[] {
  if (brief.format === AssessmentFormat.Timed && brief.timeLimitMinutes !== null) {
    return [
      `${brief.timeLimitMinutes} min timed`,
      brief.startWindowHours === null
        ? "start before invite expires"
        : `start within ${describeStartWindow(brief.startWindowHours)}`,
    ];
  }
  return [`~${brief.expectedHours}h`, pluralize(brief.deadlineDays, "day")];
}

/** The facts a brief row lists under its title, in display order. */
export function describeBriefMeta(brief: AssessmentBriefSummary): string[] {
  return [
    ...describeTimeBudget(brief),
    brief.criterionCount === 1
      ? "1 rubric criterion"
      : `${brief.criterionCount} rubric criteria`,
    ASSESSMENT_ENVIRONMENT_LABELS[brief.environment],
    `v${brief.version}`,
    `updated ${formatCalendarDate(brief.updatedAt)}`,
  ];
}
