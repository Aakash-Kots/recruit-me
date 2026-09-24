import {
  AssessmentDetailSection,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { ListAssessmentDetailSectionsInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REVIEWABLE_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Submitted,
  AssessmentStatus.Completed,
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One list drives the side rail's "On this page" links, so an anchor never points
// at a section with nothing in it. Delivered always has the schedule to show.
/** The detail page's sections that have something to show, in page order. */
export function listAssessmentDetailSections({
  status,
  workbench,
}: ListAssessmentDetailSectionsInput): AssessmentDetailSection[] {
  const hasAgentActivity =
    workbench !== null &&
    (workbench.metrics.promptCount > 0 || workbench.metrics.agentTurnCount > 0);

  return [
    AssessmentDetailSection.Delivered,
    hasAgentActivity ? AssessmentDetailSection.Approach : null,
    hasAgentActivity ? AssessmentDetailSection.WorkingWithAi : null,
    REVIEWABLE_STATUSES.includes(status)
      ? AssessmentDetailSection.Review
      : null,
  ].filter((section): section is AssessmentDetailSection => section !== null);
}
