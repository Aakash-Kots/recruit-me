import { AssessmentStatus } from "@/lib/enums/assessments";
import { OverviewAttentionKind } from "@/lib/enums/organizations";
import { isCallAwaitingOutcome } from "@/lib/helpers/calls/is-call-awaiting-outcome";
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
/** Submitted work, lapsed deadlines and calls missing an outcome, longest waiting first. */
export function buildOverviewAttentionItems({
  assessments,
  calls,
  now,
}: BuildOverviewAttentionItemsInput): OverviewAttentionItem[] {
  const assessmentItems = assessments.flatMap((assessment): OverviewAttentionItem[] => {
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
  const callItems = calls
    .filter((row) => isCallAwaitingOutcome({ call: row.call, now }))
    .map(
      (row): OverviewAttentionItem => ({
        kind: OverviewAttentionKind.CallAwaitingOutcome,
        since: row.call.scheduledAt,
        call: row,
      }),
    );

  return [...assessmentItems, ...callItems].toSorted(
    (left, right) => left.since.getTime() - right.since.getTime(),
  );
}
