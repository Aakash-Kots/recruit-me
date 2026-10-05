import { AssessmentDetailSection } from "@/lib/enums/assessments";
import type { ListAssessmentDetailSectionsInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One list drives the side rail's links, so no anchor points at an empty section;
// an empty Outcomes card says why, and Recording shows whenever the attempt records.
/** The detail page's sections that have something to show, in page order. */
export function listAssessmentDetailSections({
  workbench,
  isRecordingRequired,
  hasFollowUp,
}: ListAssessmentDetailSectionsInput): AssessmentDetailSection[] {
  const hasAgentActivity =
    workbench !== null &&
    (workbench.metrics.promptCount > 0 || workbench.metrics.agentTurnCount > 0);

  return [
    AssessmentDetailSection.Outcomes,
    AssessmentDetailSection.Delivered,
    hasAgentActivity ? AssessmentDetailSection.WorkingWithAi : null,
    isRecordingRequired ? AssessmentDetailSection.Recording : null,
    hasFollowUp ? AssessmentDetailSection.FollowUp : null,
  ].filter((section): section is AssessmentDetailSection => section !== null);
}
