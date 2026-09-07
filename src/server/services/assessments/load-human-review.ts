import { eq } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { computeWeightedRubricScore } from "@/lib/helpers/assessments/compute-weighted-rubric-score";
import type {
  AssessmentHumanReviewBoard,
  AssessmentHumanReviewScore,
  AssessmentHumanReviewSummary,
} from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentHumanReview, user } from "@/server/db/schema";
import { listCriteriaAtVersion } from "@/server/services/assessment-briefs/helpers";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAssessmentHumanReviewInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Its own service rather than a field on the dashboard: that return type is
// shared with the candidate, and a reviewer's score must never reach them.
/** The pinned rubric, every reviewer's sheet, and the actor's own scores. */
export async function loadAssessmentHumanReview({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: LoadAssessmentHumanReviewInput): Promise<AssessmentHumanReviewBoard> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  // At the assessment's pinned version, not the brief's current one: editing a
  // rubric after issue must not move what an existing score was scored against.
  const criteria = await listCriteriaAtVersion({
    briefId: row.briefId,
    briefVersion: row.briefVersion,
    database,
  });

  const scoreRows = await database
    .select({
      reviewerUserId: assessmentHumanReview.reviewerUserId,
      reviewerName: user.name,
      criterionId: assessmentHumanReview.criterionId,
      score: assessmentHumanReview.score,
      comment: assessmentHumanReview.comment,
    })
    .from(assessmentHumanReview)
    .innerJoin(user, eq(user.id, assessmentHumanReview.reviewerUserId))
    .where(eq(assessmentHumanReview.assessmentId, assessmentId));

  const scoresByReviewer = new Map<
    string,
    { reviewerName: string; scores: AssessmentHumanReviewScore[] }
  >();
  for (const scoreRow of scoreRows) {
    const held = scoresByReviewer.get(scoreRow.reviewerUserId) ?? {
      reviewerName: scoreRow.reviewerName,
      scores: [],
    };
    scoresByReviewer.set(scoreRow.reviewerUserId, {
      reviewerName: held.reviewerName,
      scores: [
        ...held.scores,
        {
          criterionId: scoreRow.criterionId,
          score: scoreRow.score,
          comment: scoreRow.comment,
        },
      ],
    });
  }

  const reviewers: AssessmentHumanReviewSummary[] = [
    ...scoresByReviewer.entries(),
  ].map(([reviewerUserId, entry]) => {
    const weightedScore = computeWeightedRubricScore({
      criteria,
      scores: entry.scores,
    });
    return {
      reviewerUserId,
      reviewerName: entry.reviewerName,
      scores: entry.scores,
      weightedScore,
      isComplete: weightedScore !== null,
    };
  });

  // Only complete sheets average: a partial sheet reads low for a reason that
  // has nothing to do with the candidate.
  const completeScores = reviewers.flatMap((reviewer) =>
    reviewer.weightedScore === null ? [] : [reviewer.weightedScore],
  );

  return {
    criteria,
    reviewers,
    ownScores:
      reviewers.find((reviewer) => reviewer.reviewerUserId === actorUserId)
        ?.scores ?? [],
    overallWeightedMean:
      completeScores.length === 0
        ? null
        : completeScores.reduce((total, score) => total + score, 0) /
          completeScores.length,
    hasCompleteScoreSet: completeScores.length > 0,
  };
}
