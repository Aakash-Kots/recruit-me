import {
  ASSESSMENT_STATUS_LABELS_BY_AUDIENCE,
  ASSESSMENT_STATUS_TONES,
} from "@/lib/constants/assessments";
import { StatusTone } from "@/lib/enums/status";
import type { DescribeAssessmentHeaderStatusInput } from "@/lib/types/assessments";
import type { PageHeaderStatus } from "@/lib/types/page-header";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A header has room for one dot, so an overdue assessment takes the amber tone
// and says so in its label rather than showing a second status beside it.
/** The single dot-and-label status a page header shows for an assessment. */
export function describeAssessmentHeaderStatus({
  status,
  isOverdue,
  audience,
}: DescribeAssessmentHeaderStatusInput): PageHeaderStatus {
  const label = ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[audience][status];
  if (!isOverdue) return { tone: ASSESSMENT_STATUS_TONES[audience][status], label };
  return { tone: StatusTone.Amber, label: `${label} · overdue` };
}
