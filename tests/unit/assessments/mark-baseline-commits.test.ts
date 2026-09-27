import { describe, expect, test } from "vitest";
import { markBaselineCommits } from "@/lib/helpers/assessments/mark-baseline-commits";
import type { IngestedAssessmentCommit } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

function commitAt(sha: string, isoDate: string): IngestedAssessmentCommit {
  return {
    sha,
    message: sha,
    authoredAt: new Date(isoDate),
    committedAt: new Date(isoDate),
    additions: 1,
    deletions: 0,
    changedFileCount: 1,
    isCandidateAuthored: true,
    isBaseline: false,
    isMergeCommit: false,
    isAfterDeadline: false,
  };
}

// Newest first, as GitHub's history returns it.
const COMMITS: readonly IngestedAssessmentCommit[] = [
  commitAt("newest", "2026-09-03T00:00:00Z"),
  commitAt("middle", "2026-09-02T00:00:00Z"),
  commitAt("baseline", "2026-09-01T00:00:00Z"),
  commitAt("oldest", "2026-08-31T00:00:00Z"),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("markBaselineCommits", () => {
  test("marks the baseline and everything older when the sha is in the walk", () => {
    const marked = markBaselineCommits({
      commits: COMMITS,
      baselineSha: "baseline",
      baselineCommittedAt: null,
    });

    expect(marked.map((commit) => commit.isBaseline)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  test("marks the baseline commit itself", () => {
    const marked = markBaselineCommits({
      commits: COMMITS,
      baselineSha: "baseline",
      baselineCommittedAt: null,
    });

    expect(marked.find((commit) => commit.sha === "baseline")?.isBaseline).toBe(
      true,
    );
  });

  test("falls back to the timestamp when the sha is outside the window", () => {
    const marked = markBaselineCommits({
      commits: COMMITS,
      baselineSha: "not-in-this-page",
      baselineCommittedAt: new Date("2026-09-01T00:00:00Z"),
    });

    expect(marked.map((commit) => commit.isBaseline)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  test("marks nothing when neither the sha nor the timestamp is known", () => {
    const marked = markBaselineCommits({
      commits: COMMITS,
      baselineSha: "not-in-this-page",
      baselineCommittedAt: null,
    });

    expect(marked.every((commit) => !commit.isBaseline)).toBe(true);
  });

  test("marks nothing when the repository has no baseline", () => {
    const marked = markBaselineCommits({
      commits: COMMITS,
      baselineSha: null,
      baselineCommittedAt: new Date("2026-09-01T00:00:00Z"),
    });

    expect(marked.every((commit) => !commit.isBaseline)).toBe(true);
  });

  test("leaves the input untouched", () => {
    markBaselineCommits({
      commits: COMMITS,
      baselineSha: "baseline",
      baselineCommittedAt: null,
    });

    expect(COMMITS.every((commit) => !commit.isBaseline)).toBe(true);
  });
});
