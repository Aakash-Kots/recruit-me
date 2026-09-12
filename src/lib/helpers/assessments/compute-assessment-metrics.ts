import { ASSESSMENT_PULL_REQUEST_SIZE_BUCKETS } from "@/lib/constants/assessments";
import {
  PullRequestCiVerdict,
  PullRequestReviewState,
  PullRequestSizeBucket,
  PullRequestState,
} from "@/lib/enums/assessments";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import type {
  AssessmentMetrics,
  AssessmentPullRequestMetric,
  ComputeAssessmentMetricsInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_DAY = 86_400_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The line count a size band is measured by. */
function toPullRequestSize(pullRequest: AssessmentPullRequestMetric): number {
  return pullRequest.additions + pullRequest.deletions;
}

/** The band a line count falls in, using half-open bands so nothing is counted twice. */
function toSizeBucket(lines: number): PullRequestSizeBucket {
  // Walked from the largest band down, so the first band whose floor the line
  // count clears owns it and every count lands in exactly one bucket.
  const band = [...ASSESSMENT_PULL_REQUEST_SIZE_BUCKETS]
    .reverse()
    .find((entry) => lines >= entry.minLines);

  return band?.bucket ?? PullRequestSizeBucket.UnderOneHundred;
}

/** The mean of a list, or null when there is nothing to average. */
function toMean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** The median of a list, averaging the middle pair when the count is even. */
function toMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 1) return sorted[middle] ?? null;

  const lower = sorted[middle - 1];
  const upper = sorted[middle];
  if (lower === undefined || upper === undefined) return null;
  return (lower + upper) / 2;
}

/** Round to one decimal, where the difference between 1.5 and 2 is real. */
function toOneDecimal(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

// Floor rather than round, because a pull request opened 47 hours in was opened
// on day 1; clamped at zero so a reconciled pre-acceptance pull request never
// renders a negative day count.
/** Whole days between two moments, or null when either is unknown. */
function toDayCount(from: Date | null, to: Date | null): number | null {
  if (from === null || to === null) return null;
  const days = Math.floor((to.getTime() - from.getTime()) / MILLISECONDS_PER_DAY);
  return Math.max(days, 0);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The exclusion rules live inside rather than at the call sites, because they are
// exactly what a company will argue about and a test has to be able to pin them:
// a commit counts when the candidate wrote it and it is neither template nor a
// merge, a pull request counts unless it is a draft, and a review counts unless
// the candidate left it on their own work.
//
// Counts are 0 when nothing matched; anything with a denominator or an extremum
// is null, because "wrote no code" and "we have no data" are different answers.
/** Compute the shape of a candidate's work from stored activity. */
export function computeAssessmentMetrics({
  commits,
  pullRequests,
  reviews,
  acceptedAt,
  submittedAt,
}: ComputeAssessmentMetricsInput): AssessmentMetrics {
  const countedCommits = commits.filter(isCountedCandidateCommit);
  const countedPullRequests = pullRequests.filter(
    (pullRequest) => !pullRequest.isDraft,
  );
  const countedReviews = reviews.filter(
    (review) => !review.isCandidateAuthored,
  );

  const pullRequestSizes = countedPullRequests.map(toPullRequestSize);
  const commitSizes = countedCommits.map(
    (commit) => commit.additions + commit.deletions,
  );

  const sizeBuckets: Record<PullRequestSizeBucket, number> = {
    [PullRequestSizeBucket.UnderOneHundred]: 0,
    [PullRequestSizeBucket.OneHundredToFourHundred]: 0,
    [PullRequestSizeBucket.FourHundredToOneThousand]: 0,
    [PullRequestSizeBucket.OverOneThousand]: 0,
  };
  for (const size of pullRequestSizes) {
    sizeBuckets[toSizeBucket(size)] += 1;
  }

  // A pull request still running sits on neither side of the ratio: it has not
  // passed and it has not failed.
  const passingCount = countedPullRequests.filter(
    (pullRequest) => pullRequest.ciVerdict === PullRequestCiVerdict.Passing,
  ).length;
  const failingCount = countedPullRequests.filter(
    (pullRequest) => pullRequest.ciVerdict === PullRequestCiVerdict.Failing,
  ).length;
  const ciRatedPullRequestCount = passingCount + failingCount;

  const firstOpenedAt = countedPullRequests.reduce<Date | null>(
    (earliest, pullRequest) =>
      earliest === null || pullRequest.openedAt.getTime() < earliest.getTime()
        ? pullRequest.openedAt
        : earliest,
    null,
  );

  const meanPullRequestSize = toMean(pullRequestSizes);
  const medianPullRequestSize = toMedian(pullRequestSizes);
  const meanCommitSize = toMean(commitSizes);

  return {
    pullRequestCount: countedPullRequests.length,
    mergedPullRequestCount: countedPullRequests.filter(
      (pullRequest) => pullRequest.state === PullRequestState.Merged,
    ).length,
    meanPullRequestSize:
      meanPullRequestSize === null ? null : Math.round(meanPullRequestSize),
    medianPullRequestSize:
      medianPullRequestSize === null ? null : Math.round(medianPullRequestSize),
    pullRequestSizeBuckets: sizeBuckets,
    meanFilesPerPullRequest: toOneDecimal(
      toMean(countedPullRequests.map((pullRequest) => pullRequest.changedFileCount)),
    ),
    meanCommitsPerPullRequest: toOneDecimal(
      toMean(countedPullRequests.map((pullRequest) => pullRequest.commitCount)),
    ),
    commitCount: countedCommits.length,
    totalAdditions: countedCommits.reduce(
      (total, commit) => total + commit.additions,
      0,
    ),
    totalDeletions: countedCommits.reduce(
      (total, commit) => total + commit.deletions,
      0,
    ),
    meanCommitSize: meanCommitSize === null ? null : Math.round(meanCommitSize),
    largestCommitSize: commitSizes.length === 0 ? null : Math.max(...commitSizes),
    reviewCount: countedReviews.length,
    changesRequestedCount: countedReviews.filter(
      (review) => review.state === PullRequestReviewState.ChangesRequested,
    ).length,
    ciPassRate:
      ciRatedPullRequestCount === 0
        ? null
        : passingCount / ciRatedPullRequestCount,
    ciRatedPullRequestCount,
    daysFromAcceptToFirstPullRequest: toDayCount(acceptedAt, firstOpenedAt),
    daysFromAcceptToSubmit: toDayCount(acceptedAt, submittedAt),
  };
}
