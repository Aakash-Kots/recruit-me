import { AssessmentStatus } from "@/lib/enums/assessments";
import { OverviewAttentionKind } from "@/lib/enums/organizations";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type {
  BuildOverviewAttentionItemsInput,
  OverviewAttentionItem,
} from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Overdue from the deadline that lapsed: the invitation when invited, the start
// window when ready, the due date once started.
function toOverdueSince(assessment: AssessmentSummary): Date {
  switch (assessment.status) {
    case AssessmentStatus.Invited:
      return assessment.invitationExpiresAt ?? assessment.updatedAt;
    case AssessmentStatus.Ready:
      return assessment.startBy ?? assessment.updatedAt;
    default:
      return assessment.dueAt ?? assessment.updatedAt;
  }
}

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
          since: toOverdueSince(assessment),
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
