import { AssessmentDetailSection } from "@/lib/enums/assessments";
import type { ListAssessmentDetailSectionsInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One list drives the side rail's "On this page" links, so an anchor never points
// at a section with nothing in it. Delivered always has the schedule to show;
// Recording shows whenever the attempt records, since even a waiting card says why.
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
    AssessmentDetailSection.Delivered,
    hasAgentActivity ? AssessmentDetailSection.WorkingWithAi : null,
    isRecordingRequired ? AssessmentDetailSection.Recording : null,
    hasFollowUp ? AssessmentDetailSection.FollowUp : null,
  ].filter((section): section is AssessmentDetailSection => section !== null);
}
