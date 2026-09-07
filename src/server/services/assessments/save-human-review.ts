import { and, eq, inArray, sql } from "drizzle-orm";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  RubricCriterionNotFoundError,
} from "@/lib/errors/assessments";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { HumanReviewScore } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentHumanReview } from "@/server/db/schema";
import { listCriteriaAtVersion } from "@/server/services/assessment-briefs/helpers";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SaveHumanReviewInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  scores: HumanReviewScore[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Any member may score, not only a manager: the person who read the code is
// usually the engineer, and gating on role would lock them out of the one thing
// they were asked to do. Cancelling still takes a manager.
/** Write one reviewer's whole sheet, clearing the criteria they left unscored. */
export async function saveHumanReview({
  organizationId,
  actorUserId,
  assessmentId,
  scores,
  database = db,
}: SaveHumanReviewInput): Promise<void> {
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

  // Locked at completion: a score is the record of a decision that has already
  // been taken, and editing it afterwards would rewrite that record.
  if (toAssessmentStatus(row.status) !== AssessmentStatus.Submitted) {
    throw new AssessmentInvalidTransitionError(
      "That assessment can no longer be scored",
    );
  }

  // The load-bearing check: it is what stops a score being written against a
  // criterion belonging to some other version of the rubric.
  const criteria = await listCriteriaAtVersion({
    briefId: row.briefId,
    briefVersion: row.briefVersion,
    database,
  });
  const criterionIds = new Set(criteria.map((criterion) => criterion.id));
  for (const score of scores) {
    if (!criterionIds.has(score.criterionId)) {
      throw new RubricCriterionNotFoundError();
    }
  }

  const cleared = scores.flatMap((score) =>
    score.score === null ? [score.criterionId] : [],
  );
  const written = scores.flatMap((score) =>
    score.score === null ? [] : [{ ...score, score: score.score }],
  );

  // Whole-sheet semantics, like updateRubric: what the reviewer submitted is
  // what they have, so a criterion they blanked stops existing.
  await database.transaction(async (transaction) => {
    if (cleared.length > 0) {
      await transaction
        .delete(assessmentHumanReview)
        .where(
          and(
            eq(assessmentHumanReview.assessmentId, assessmentId),
            eq(assessmentHumanReview.reviewerUserId, actorUserId),
            inArray(assessmentHumanReview.criterionId, cleared),
          ),
        );
    }

    if (written.length === 0) return;

    await transaction
      .insert(assessmentHumanReview)
      .values(
        written.map((score) => ({
          assessmentId,
          reviewerUserId: actorUserId,
          criterionId: score.criterionId,
          score: score.score,
          comment: score.comment,
        })),
      )
      .onConflictDoUpdate({
        target: [
          assessmentHumanReview.assessmentId,
          assessmentHumanReview.reviewerUserId,
          assessmentHumanReview.criterionId,
        ],
        set: {
          score: sql`excluded.score`,
          comment: sql`excluded.comment`,
        },
      });
  });
}
