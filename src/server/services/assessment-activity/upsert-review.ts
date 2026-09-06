import { sql } from "drizzle-orm";
import type { IngestedAssessmentPullRequestReview } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentPullRequestReview } from "@/server/db/schema";
import { findAssessmentPullRequestId } from "@/server/services/assessment-activity/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertAssessmentReviewInput = {
  assessmentRepositoryId: string;
  review: IngestedAssessmentPullRequestReview;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// False when the pull request has not been stored yet, rather than fabricating a
// stub row to hang the review off: the reconcile fetches both together and fills
// the gap, and a stub would leave a titleless pull request in the table.
/** Store one submitted review, or report that its pull request is not here yet. */
export async function upsertAssessmentReview({
  assessmentRepositoryId,
  review,
  database = db,
}: UpsertAssessmentReviewInput): Promise<boolean> {
  const pullRequestId = await findAssessmentPullRequestId({
    assessmentRepositoryId,
    number: review.pullRequestNumber,
    database,
  });
  if (pullRequestId === null) return false;

  await database
    .insert(assessmentPullRequestReview)
    .values({
      pullRequestId,
      githubReviewId: review.githubReviewId,
      reviewerLogin: review.reviewerLogin,
      state: review.state,
      body: review.body,
      submittedAt: review.submittedAt,
    })
    .onConflictDoUpdate({
      target: assessmentPullRequestReview.githubReviewId,
      // A review can be edited or dismissed after it was submitted, which
      // changes both its verdict and its body.
      set: {
        state: sql`excluded.state`,
        body: sql`excluded.body`,
        submittedAt: sql`excluded.submitted_at`,
      },
    });

  return true;
}
