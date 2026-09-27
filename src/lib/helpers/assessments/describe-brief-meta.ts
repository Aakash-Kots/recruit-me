import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The facts a brief row lists under its title, in display order. */
export function describeBriefMeta(brief: AssessmentBriefSummary): string[] {
  return [`v${brief.version}`, `updated ${formatCalendarDate(brief.updatedAt)}`];
}
