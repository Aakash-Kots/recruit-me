import { ASSESSMENT_ENVIRONMENT_LABELS } from "@/lib/constants/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The facts a brief row lists under its title, in display order. */
export function describeBriefMeta(brief: AssessmentBriefSummary): string[] {
  return [
    `~${brief.expectedHours}h`,
    pluralize(brief.deadlineDays, "day"),
    brief.criterionCount === 1
      ? "1 rubric criterion"
      : `${brief.criterionCount} rubric criteria`,
    ASSESSMENT_ENVIRONMENT_LABELS[brief.environment],
    `v${brief.version}`,
    `updated ${formatCalendarDate(brief.updatedAt)}`,
  ];
}
