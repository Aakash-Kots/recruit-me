import { AssessmentStatus } from "@/lib/enums/assessments";
import { OverviewAttentionKind } from "@/lib/enums/organizations";
import { toAssessmentDeadline } from "@/lib/helpers/organizations/to-assessment-deadline";
import type {
  BuildOverviewAttentionItemsInput,
  OverviewAttentionItem,
} from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A submitted assessment is never overdue, so no assessment lands in the list twice.
/** Submitted work and lapsed deadlines, longest waiting first. */
export function buildOverviewAttentionItems({
  assessments,
}: BuildOverviewAttentionItemsInput): OverviewAttentionItem[] {
  const items = assessments.flatMap((assessment): OverviewAttentionItem[] => {
    if (assessment.status === AssessmentStatus.Submitted) {
      return [
        {
          kind: OverviewAttentionKind.AssessmentSubmitted,
          since: assessment.milestones.submittedAt ?? assessment.updatedAt,
          assessment,
        },
      ];
    }
    if (assessment.isOverdue) {
      return [
        {
          kind: OverviewAttentionKind.AssessmentOverdue,
          since: toAssessmentDeadline(assessment) ?? assessment.updatedAt,
          assessment,
        },
      ];
    }
    return [];
  });

  return items.toSorted(
    (left, right) => left.since.getTime() - right.since.getTime(),
  );
}
