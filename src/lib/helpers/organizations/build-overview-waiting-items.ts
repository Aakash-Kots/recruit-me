import { ASSESSMENT_LIVE_STATUSES } from "@/lib/constants/assessments";
import { toAssessmentDeadline } from "@/lib/helpers/organizations/to-assessment-deadline";
import type {
  BuildOverviewWaitingItemsInput,
  OverviewWaitingItem,
} from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An overdue attempt is the workspace's to chase, so it stays in "Your move"
// and never shows here as well.
/** Assessments still with the candidate and inside their deadline, soonest deadline first and undated ones last. */
export function buildOverviewWaitingItems({
  assessments,
}: BuildOverviewWaitingItemsInput): OverviewWaitingItem[] {
  const items = assessments
    .filter(
      (assessment) =>
        ASSESSMENT_LIVE_STATUSES.includes(assessment.status) &&
        !assessment.isOverdue,
    )
    .map((assessment) => ({
      deadline: toAssessmentDeadline(assessment),
      assessment,
    }));

  return items.toSorted(
    (left, right) =>
      (left.deadline?.getTime() ?? Number.POSITIVE_INFINITY) -
      (right.deadline?.getTime() ?? Number.POSITIVE_INFINITY),
  );
}
