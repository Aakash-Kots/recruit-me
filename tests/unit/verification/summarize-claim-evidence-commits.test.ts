import { describe, expect, test } from "vitest";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import { summarizeClaimEvidenceCommits } from "@/lib/helpers/verification/summarize-claim-evidence-commits";
import type {
  ClaimEvidenceWindow,
  GithubEvidenceCommit,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const WINDOW: ClaimEvidenceWindow = {
  fromIso: "2022-01-01T00:00:00.000Z",
  untilIso: "2024-03-01T00:00:00.000Z",
  isUnbounded: false,
  isOpenEnded: false,
  monthCount: 26,
};

function buildCommit(
  overrides: Partial<GithubEvidenceCommit> = {},
): GithubEvidenceCommit {
  return {
    id: "commit-1",
    githubRepositoryId: "repo-1",
    authoredAtMs: Date.parse("2023-04-11T00:00:00.000Z"),
    exclusionReason: null,
    ...overrides,
  };
}

function summarize(
  commits: GithubEvidenceCommit[],
  window: ClaimEvidenceWindow = WINDOW,
) {
  return summarizeClaimEvidenceCommits({ commits, window });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeClaimEvidenceCommits", () => {
  test("no commits produces explicit zeroes rather than nulls", () => {
    const counts = summarize([]);

    expect(counts.inRange).toBe(0);
    expect(counts.beforeRange).toBe(0);
    expect(counts.afterRange).toBe(0);
  });

  test("commits are split either side of the claimed period", () => {
    const counts = summarize([
      buildCommit({ id: "a", authoredAtMs: Date.parse("2019-05-01") }),
      buildCommit({ id: "b", authoredAtMs: Date.parse("2023-04-11") }),
      buildCommit({ id: "c", authoredAtMs: Date.parse("2025-08-01") }),
    ]);

    expect(counts.beforeRange).toBe(1);
    expect(counts.inRange).toBe(1);
    expect(counts.afterRange).toBe(1);
  });

  // This shape is the entire difference between contradicted and unsupported.
  // Activity that exists but lands wholly outside the claimed period is
  // positive conflict; a bundle that hid it could only ever agree with the
  // resume.
  test("activity only outside the period is reported, not hidden", () => {
    const counts = summarize(
      Array.from({ length: 5 }, (_, index) =>
        buildCommit({
          id: `old-${index}`,
          authoredAtMs: Date.parse(`2019-0${index + 1}-01`),
        }),
      ),
    );

    expect(counts.inRange).toBe(0);
    expect(counts.beforeRange).toBe(5);
    expect(counts.firstAtIso).not.toBeNull();
  });

  // A claim backed by 400 commits of which 380 were discounted is a different
  // picture entirely, so both numbers have to survive.
  test("excluded commits are counted separately and never counted as activity", () => {
    const counts = summarize([
      buildCommit({ id: "a" }),
      buildCommit({
        id: "b",
        exclusionReason: GithubCommitExclusionReason.BulkImport,
      }),
      buildCommit({
        id: "c",
        authoredAtMs: Date.parse("2019-05-01"),
        exclusionReason: GithubCommitExclusionReason.ImplausibleCadence,
      }),
    ]);

    expect(counts.inRange).toBe(1);
    expect(counts.excludedInRange).toBe(1);
    expect(counts.excludedOutOfRange).toBe(1);
  });

  // An invented period is how a false contradicted gets manufactured, so a
  // claim the resume never dated puts everything in range.
  test("an unbounded period counts the whole history as in range", () => {
    const counts = summarize(
      [
        buildCommit({ id: "a", authoredAtMs: Date.parse("2015-01-01") }),
        buildCommit({ id: "b", authoredAtMs: Date.parse("2026-01-01") }),
      ],
      {
        fromIso: null,
        untilIso: null,
        isUnbounded: true,
        isOpenEnded: false,
        monthCount: null,
      },
    );

    expect(counts.inRange).toBe(2);
    expect(counts.beforeRange).toBe(0);
    expect(counts.afterRange).toBe(0);
  });

  test("active months and repositories are counted distinctly", () => {
    const counts = summarize([
      buildCommit({ id: "a", authoredAtMs: Date.parse("2023-04-01") }),
      buildCommit({ id: "b", authoredAtMs: Date.parse("2023-04-20") }),
      buildCommit({
        id: "c",
        githubRepositoryId: "repo-2",
        authoredAtMs: Date.parse("2023-07-01"),
      }),
    ]);

    expect(counts.activeMonthsInRange).toBe(2);
    expect(counts.repositoryCountInRange).toBe(2);
  });

  test("first and last bounds cover the whole history, not only the period", () => {
    const counts = summarize([
      buildCommit({ id: "a", authoredAtMs: Date.parse("2019-04-11") }),
      buildCommit({ id: "b", authoredAtMs: Date.parse("2023-04-11") }),
    ]);

    expect(counts.firstAtIso?.slice(0, 10)).toBe("2019-04-11");
    expect(counts.firstInRangeAtIso?.slice(0, 10)).toBe("2023-04-11");
  });

  // Six-figure histories are normal, and spreading that many arguments into
  // Math.min would overflow the call stack.
  test("a six-figure history does not overflow the stack", () => {
    const commits = Array.from({ length: 150_000 }, (_, index) =>
      buildCommit({
        id: `commit-${index}`,
        authoredAtMs: Date.parse("2023-01-01") + index * 1_000,
      }),
    );

    expect(summarize(commits).inRange).toBe(150_000);
  });
});
