import { describe, expect, test } from "vitest";
import { flagCommitTimeAnomalies } from "@/lib/helpers/assessment-evals/flag-commit-time-anomalies";
import type { CommitTimes } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** Commits made the given numbers of seconds after noon, in compare order. */
function commitsAt(...seconds: number[]): CommitTimes[] {
  return seconds.map((second) => ({
    committedAt: new Date(Date.UTC(2026, 8, 26, 12, 0, second)),
  }));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("flagCommitTimeAnomalies", () => {
  test("flags nothing for commits spread out in order", () => {
    expect(flagCommitTimeAnomalies(commitsAt(0, 600, 1_200))).toEqual([
      { isTimeBeforePrevious: false, isPossiblyRewritten: false },
      { isTimeBeforePrevious: false, isPossiblyRewritten: false },
      { isTimeBeforePrevious: false, isPossiblyRewritten: false },
    ]);
  });

  test("flags a commit whose time runs backwards", () => {
    const flags = flagCommitTimeAnomalies(commitsAt(0, 600, 300));

    expect(flags.map((flag) => flag.isTimeBeforePrevious)).toEqual([
      false,
      false,
      true,
    ]);
  });

  test("flags three commits within a minute as possibly rewritten", () => {
    const flags = flagCommitTimeAnomalies(commitsAt(0, 20, 40, 900));

    expect(flags.map((flag) => flag.isPossiblyRewritten)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  test("leaves two quick commits alone", () => {
    const flags = flagCommitTimeAnomalies(commitsAt(0, 20, 900));

    expect(flags.every((flag) => !flag.isPossiblyRewritten)).toBe(true);
  });

  test("bounds a run by its first commit, not by each gap", () => {
    const flags = flagCommitTimeAnomalies(commitsAt(0, 50, 100, 150));

    expect(flags.every((flag) => !flag.isPossiblyRewritten)).toBe(true);
  });

  test("returns nothing for no commits", () => {
    expect(flagCommitTimeAnomalies([])).toEqual([]);
  });
});
