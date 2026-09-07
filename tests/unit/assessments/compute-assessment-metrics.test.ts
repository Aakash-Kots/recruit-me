import { describe, expect, test } from "vitest";
import {
  PullRequestCiVerdict,
  PullRequestReviewState,
  PullRequestSizeBucket,
  PullRequestState,
} from "@/lib/enums/assessments";
import { computeAssessmentMetrics } from "@/lib/helpers/assessments/compute-assessment-metrics";
import type {
  AssessmentCommitMetric,
  AssessmentPullRequestMetric,
  AssessmentReviewMetric,
  ComputeAssessmentMetricsInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY: ComputeAssessmentMetricsInput = {
  commits: [],
  pullRequests: [],
  reviews: [],
  acceptedAt: null,
  submittedAt: null,
};

function commit(
  overrides: Partial<AssessmentCommitMetric> = {},
): AssessmentCommitMetric {
  return {
    additions: 10,
    deletions: 5,
    isCandidateAuthored: true,
    isBaseline: false,
    isMergeCommit: false,
    ...overrides,
  };
}

function pullRequest(
  overrides: Partial<AssessmentPullRequestMetric> = {},
): AssessmentPullRequestMetric {
  return {
    state: PullRequestState.Open,
    isDraft: false,
    additions: 50,
    deletions: 10,
    changedFileCount: 2,
    commitCount: 3,
    openedAt: new Date("2026-09-02T00:00:00Z"),
    ciVerdict: PullRequestCiVerdict.NoRuns,
    ...overrides,
  };
}

function review(
  overrides: Partial<AssessmentReviewMetric> = {},
): AssessmentReviewMetric {
  return {
    state: PullRequestReviewState.Commented,
    isCandidateAuthored: false,
    ...overrides,
  };
}

/** Every metric that is null rather than zero when there is nothing to measure. */
const NULLABLE_METRICS = [
  "meanPullRequestSize",
  "medianPullRequestSize",
  "meanFilesPerPullRequest",
  "meanCommitsPerPullRequest",
  "meanCommitSize",
  "largestCommitSize",
  "ciPassRate",
  "daysFromAcceptToFirstPullRequest",
  "daysFromAcceptToSubmit",
] as const;

/** Every metric that is zero rather than null when there is nothing to measure. */
const COUNT_METRICS = [
  "pullRequestCount",
  "mergedPullRequestCount",
  "commitCount",
  "totalAdditions",
  "totalDeletions",
  "reviewCount",
  "changesRequestedCount",
  "ciRatedPullRequestCount",
] as const;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeAssessmentMetrics", () => {
  test.each(NULLABLE_METRICS)(
    "reports %s as null rather than zero on empty input",
    (metric) => {
      expect(computeAssessmentMetrics(EMPTY)[metric]).toBeNull();
    },
  );

  test.each(COUNT_METRICS)("reports %s as zero on empty input", (metric) => {
    expect(computeAssessmentMetrics(EMPTY)[metric]).toBe(0);
  });

  test("reports every size bucket on empty input", () => {
    expect(computeAssessmentMetrics(EMPTY).pullRequestSizeBuckets).toEqual({
      [PullRequestSizeBucket.UnderOneHundred]: 0,
      [PullRequestSizeBucket.OneHundredToFourHundred]: 0,
      [PullRequestSizeBucket.FourHundredToOneThousand]: 0,
      [PullRequestSizeBucket.OverOneThousand]: 0,
    });
  });

  test("counts only commits the candidate wrote", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      commits: [commit(), commit({ isCandidateAuthored: false })],
    });

    expect(metrics.commitCount).toBe(1);
  });

  test("excludes baseline commits the template brought in", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      commits: [commit(), commit({ isBaseline: true })],
    });

    expect(metrics.commitCount).toBe(1);
  });

  test("excludes merge commits, whose lines are counted on the branch", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      commits: [commit(), commit({ isMergeCommit: true, additions: 500 })],
    });

    expect(metrics.commitCount).toBe(1);
    expect(metrics.totalAdditions).toBe(10);
  });

  test("sums additions and deletions over counted commits only", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      commits: [
        commit({ additions: 10, deletions: 5 }),
        commit({ additions: 20, deletions: 1 }),
        commit({ additions: 99, deletions: 99, isBaseline: true }),
      ],
    });

    expect(metrics.totalAdditions).toBe(30);
    expect(metrics.totalDeletions).toBe(6);
    expect(metrics.meanCommitSize).toBe(18);
    expect(metrics.largestCommitSize).toBe(21);
  });

  test("excludes drafts from every pull request metric", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      pullRequests: [
        pullRequest({ additions: 50, deletions: 10 }),
        pullRequest({ isDraft: true, additions: 900, deletions: 900 }),
      ],
    });

    expect(metrics.pullRequestCount).toBe(1);
    expect(metrics.meanPullRequestSize).toBe(60);
  });

  test("counts closed unmerged pull requests, and merges separately", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      pullRequests: [
        pullRequest({ state: PullRequestState.Merged }),
        pullRequest({ state: PullRequestState.Closed }),
        pullRequest({ state: PullRequestState.Open }),
      ],
    });

    expect(metrics.pullRequestCount).toBe(3);
    expect(metrics.mergedPullRequestCount).toBe(1);
  });

  test.each([
    [[10], 10],
    [[10, 30], 20],
    [[10, 30, 80], 30],
    [[10, 20, 30, 50], 25],
  ])("takes the median of %j as %i", (sizes, expected) => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      pullRequests: sizes.map((size) =>
        pullRequest({ additions: size, deletions: 0 }),
      ),
    });

    expect(metrics.medianPullRequestSize).toBe(expected);
  });

  test.each([
    [0, PullRequestSizeBucket.UnderOneHundred],
    [99, PullRequestSizeBucket.UnderOneHundred],
    [100, PullRequestSizeBucket.OneHundredToFourHundred],
    [399, PullRequestSizeBucket.OneHundredToFourHundred],
    [400, PullRequestSizeBucket.FourHundredToOneThousand],
    [999, PullRequestSizeBucket.FourHundredToOneThousand],
    [1000, PullRequestSizeBucket.OverOneThousand],
    [5000, PullRequestSizeBucket.OverOneThousand],
  ])("puts a %i line pull request in %s", (lines, bucket) => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      pullRequests: [pullRequest({ additions: lines, deletions: 0 })],
    });

    expect(metrics.pullRequestSizeBuckets[bucket]).toBe(1);
  });

  test.each([
    [[1, 2], 1.5],
    [[1, 1, 2], 1.3],
  ])("rounds a mean of %j per pull request to one decimal", (counts, expected) => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      pullRequests: counts.map((count) =>
        pullRequest({ changedFileCount: count, commitCount: count }),
      ),
    });

    expect(metrics.meanFilesPerPullRequest).toBe(expected);
    expect(metrics.meanCommitsPerPullRequest).toBe(expected);
  });

  test("counts every review state as feedback", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      reviews: [
        review({ state: PullRequestReviewState.Approved }),
        review({ state: PullRequestReviewState.Commented }),
        review({ state: PullRequestReviewState.Dismissed }),
        review({ state: PullRequestReviewState.ChangesRequested }),
      ],
    });

    expect(metrics.reviewCount).toBe(4);
    expect(metrics.changesRequestedCount).toBe(1);
  });

  test("excludes the candidate's reviews of their own work", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      reviews: [
        review(),
        review({
          isCandidateAuthored: true,
          state: PullRequestReviewState.ChangesRequested,
        }),
      ],
    });

    expect(metrics.reviewCount).toBe(1);
    expect(metrics.changesRequestedCount).toBe(0);
  });

  test("rates CI over the pull requests that finished running", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      pullRequests: [
        pullRequest({ ciVerdict: PullRequestCiVerdict.Passing }),
        pullRequest({ ciVerdict: PullRequestCiVerdict.Failing }),
        pullRequest({ ciVerdict: PullRequestCiVerdict.Running }),
        pullRequest({ ciVerdict: PullRequestCiVerdict.NoRuns }),
      ],
    });

    expect(metrics.ciPassRate).toBe(0.5);
    expect(metrics.ciRatedPullRequestCount).toBe(2);
  });

  test.each([[PullRequestCiVerdict.NoRuns], [PullRequestCiVerdict.Running]])(
    "reports no pass rate when every pull request is %s",
    (ciVerdict) => {
      const metrics = computeAssessmentMetrics({
        ...EMPTY,
        pullRequests: [pullRequest({ ciVerdict }), pullRequest({ ciVerdict })],
      });

      expect(metrics.ciPassRate).toBeNull();
      expect(metrics.ciRatedPullRequestCount).toBe(0);
    },
  );

  test("floors the days to submit, so 47 hours is day one", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      acceptedAt: new Date("2026-09-01T00:00:00Z"),
      submittedAt: new Date("2026-09-02T23:00:00Z"),
    });

    expect(metrics.daysFromAcceptToSubmit).toBe(1);
  });

  test("measures the days to the earliest counted pull request", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      acceptedAt: new Date("2026-09-01T00:00:00Z"),
      pullRequests: [
        pullRequest({ openedAt: new Date("2026-09-05T00:00:00Z") }),
        pullRequest({ openedAt: new Date("2026-09-03T00:00:00Z") }),
      ],
    });

    expect(metrics.daysFromAcceptToFirstPullRequest).toBe(2);
  });

  test("clamps a pull request opened before acceptance to zero days", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      acceptedAt: new Date("2026-09-05T00:00:00Z"),
      pullRequests: [
        pullRequest({ openedAt: new Date("2026-09-01T00:00:00Z") }),
      ],
    });

    expect(metrics.daysFromAcceptToFirstPullRequest).toBe(0);
  });

  test("reports no day counts without an acceptance", () => {
    const metrics = computeAssessmentMetrics({
      ...EMPTY,
      submittedAt: new Date("2026-09-02T00:00:00Z"),
      pullRequests: [pullRequest()],
    });

    expect(metrics.daysFromAcceptToFirstPullRequest).toBeNull();
    expect(metrics.daysFromAcceptToSubmit).toBeNull();
  });

  test("leaves the input arrays untouched", () => {
    const commits = [commit()];
    const pullRequests = [pullRequest()];
    const reviews = [review()];

    computeAssessmentMetrics({
      ...EMPTY,
      commits,
      pullRequests,
      reviews,
    });

    expect(commits).toEqual([commit()]);
    expect(pullRequests).toEqual([pullRequest()]);
    expect(reviews).toEqual([review()]);
  });
});
