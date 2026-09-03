import { describe, expect, test } from "vitest";
import { EVAL_LARGEST_GAP_MIN_SCORES } from "@/lib/constants/eval";
import { selectByLargestScoreGap } from "@/lib/helpers/eval/select-by-largest-score-gap";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("selectByLargestScoreGap", () => {
  test("the scores above the largest gap are selected", () => {
    // 0.9, 0.85 | 0.3, 0.25 — the gap between 0.85 and 0.3 is the largest.
    expect(selectByLargestScoreGap([0.9, 0.85, 0.3, 0.25]).sort()).toEqual([
      0, 1,
    ]);
  });

  test("indices point back at the input order, not the sorted order", () => {
    expect(selectByLargestScoreGap([0.2, 0.95, 0.25])).toEqual([1]);
  });

  test("results are returned best first", () => {
    expect(selectByLargestScoreGap([0.85, 0.9, 0.1])).toEqual([1, 0]);
  });

  // The reason to prefer a relative rule: the same relative shape selects the
  // same claims wherever the reranker happens to put its range.
  test("shifting every score by a constant selects the same claims", () => {
    const low = selectByLargestScoreGap([0.5, 0.45, 0.1]);
    const high = selectByLargestScoreGap([0.9, 0.85, 0.5]);
    expect(low).toEqual(high);
  });

  test("a single leader is selected alone", () => {
    expect(selectByLargestScoreGap([0.95, 0.2, 0.19, 0.18])).toEqual([0]);
  });

  // Selecting nothing is the failure this rule exists to avoid: it sends
  // loadClaimVerdicts back to subject matching and the evidence term quietly
  // stops varying between candidates.
  test("something is always selected", () => {
    expect(selectByLargestScoreGap([0.5, 0.5, 0.5]).length).toBeGreaterThan(0);
    expect(selectByLargestScoreGap([0.1]).length).toBeGreaterThan(0);
  });

  test("an empty input selects nothing", () => {
    expect(selectByLargestScoreGap([])).toEqual([]);
  });

  // A gap rule over two values is a coin flip rather than a rule, so below the
  // minimum everything is kept rather than half of it being cut arbitrarily.
  test("too few scores keeps them all", () => {
    const belowMinimum = Array.from(
      { length: EVAL_LARGEST_GAP_MIN_SCORES - 1 },
      (_, index) => 1 - index / 10,
    );
    expect(selectByLargestScoreGap(belowMinimum).length).toBe(
      belowMinimum.length,
    );
  });

  test("uniformly spaced scores cut at the first gap", () => {
    expect(selectByLargestScoreGap([0.4, 0.3, 0.2, 0.1])).toEqual([0]);
  });

  test("the input array is not mutated", () => {
    const scores = [0.2, 0.9, 0.25];
    selectByLargestScoreGap(scores);
    expect(scores).toEqual([0.2, 0.9, 0.25]);
  });
});
