import type { GithubPullRequestReviewObject } from "@/lib/schemas";
import type { IngestedAssessmentPullRequestReview } from "@/lib/types/assessments";
import { toPullRequestReviewState } from "./to-pull-request-review-state";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToAssessmentPullRequestReviewInput = {
  review: GithubPullRequestReviewObject;
  /** The REST list does not carry it, so the caller supplies what it asked for. */
  pullRequestNumber: number;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Null for a review that is unsubmitted, unstorable, or unattributable. The last
// is deliberate: a review counts as feedback only when it was not the
// candidate's own, and an account GitHub cannot name cannot be ruled out.
/** Map one GitHub review to a row, or null when it is not one to store. */
export function toAssessmentPullRequestReview({
  review,
  pullRequestNumber,
}: ToAssessmentPullRequestReviewInput): IngestedAssessmentPullRequestReview | null {
  const state = toPullRequestReviewState(review.state);
  const reviewerLogin = review.user?.login ?? null;

  if (state === null || reviewerLogin === null) return null;
  if (review.submitted_at === null || review.submitted_at === undefined) {
    return null;
  }

  return {
    githubReviewId: String(review.id),
    pullRequestNumber,
    reviewerLogin,
    state,
    body: review.body ?? null,
    submittedAt: new Date(review.submitted_at),
  };
}
