import { eq } from "drizzle-orm";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentNotFoundError,
  AssessmentReviewIncompleteError,
} from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentHumanReview } from "@/server/db/schema";
import { listCriteriaAtVersion } from "@/server/services/assessment-briefs/helpers";
import { lockAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { moveLead } from "@/server/services/leads/move-lead";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompleteAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  /** Null when the review decided nothing about where the lead stands. */
  toStageId: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The decision about the candidate usually is the outcome of the review, so
// completing and moving them are one action rather than two.
/** Close a reviewed assessment and, when the review decided one, move the lead. */
export async function completeAssessment({
  organizationId,
  actorUserId,
  assessmentId,
  toStageId,
  database = db,
}: CompleteAssessmentInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  await database.transaction(async (transaction) => {
    const row = await lockAssessmentForOrganization({
      organizationId,
      assessmentId,
      database: transaction,
    });
    if (!row) throw new AssessmentNotFoundError();

    const criteria = await listCriteriaAtVersion({
      briefId: row.briefId,
      briefVersion: row.briefVersion,
      database: transaction,
    });
    const scoreRows = await transaction
      .select({
        reviewerUserId: assessmentHumanReview.reviewerUserId,
        criterionId: assessmentHumanReview.criterionId,
      })
      .from(assessmentHumanReview)
      .where(eq(assessmentHumanReview.assessmentId, assessmentId));

    const coveredByReviewer = new Map<string, Set<string>>();
    for (const scoreRow of scoreRows) {
      const held = coveredByReviewer.get(scoreRow.reviewerUserId) ?? new Set();
      held.add(scoreRow.criterionId);
      coveredByReviewer.set(scoreRow.reviewerUserId, held);
    }

    // One reviewer covering every criterion, not merely enough rows to go
    // round: two reviewers each doing half is not a completed review.
    const hasCompleteScoreSet =
      criteria.length > 0 &&
      [...coveredByReviewer.values()].some((covered) =>
        criteria.every((criterion) => covered.has(criterion.id)),
      );
    if (!hasCompleteScoreSet) throw new AssessmentReviewIncompleteError();

    // Stamps completedAt and refuses the move if someone else got there first.
    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Completed,
      expectedFrom: AssessmentStatus.Submitted,
      database: transaction,
    });

    // A nested transaction on this driver is a SAVEPOINT, so a refused move
    // takes the completion down with it rather than leaving the two disagreeing.
    if (toStageId !== null) {
      await moveLead({
        organizationId,
        actorUserId,
        leadId: row.leadId,
        toStageId,
        database: transaction,
      });
    }
  });
}
