import { describe, expect, test } from "vitest";
import { EVAL_LARGEST_GAP_MIN_SCORES } from "@/lib/constants/eval";
import { summarizeScoreDistribution } from "@/lib/helpers/eval/summarize-score-distribution";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeScoreDistribution", () => {
  test("the basic statistics describe the input", () => {
    const summary = summarizeScoreDistribution([0.2, 0.4, 0.6]);
    expect(summary.count).toBe(3);
    expect(summary.min).toBeCloseTo(0.2, 12);
    expect(summary.max).toBeCloseTo(0.6, 12);
    expect(summary.mean).toBeCloseTo(0.4, 12);
  });

  test("identical scores have no spread", () => {
    const summary = summarizeScoreDistribution([0.5, 0.5, 0.5]);
    expect(summary.standardDeviation).toBeCloseTo(0, 12);
    expect(summary.largestGap).toBeCloseTo(0, 12);
  });

  test("the standard deviation is the population one", () => {
    // Mean 0.5, deviations ±0.5, so the population sigma is exactly 0.5.
    expect(
      summarizeScoreDistribution([0, 1]).standardDeviation,
    ).toBeCloseTo(0.5, 12);
  });

  test("the largest gap is the biggest step between consecutive scores", () => {
    const summary = summarizeScoreDistribution([0.9, 0.85, 0.3, 0.25]);
    expect(summary.largestGap).toBeCloseTo(0.55, 12);
  });

  // Reported as the lowest score a largest-gap rule would keep, so it reads as a
  // threshold directly comparable to SEARCH_CLAIM_RELEVANCE_MIN_SCORE.
  test("the gap threshold is the score just above the gap", () => {
    expect(
      summarizeScoreDistribution([0.9, 0.85, 0.3, 0.25]).largestGapThreshold,
    ).toBeCloseTo(0.85, 12);
  });

  test("input order does not change the summary", () => {
    const ascending = summarizeScoreDistribution([0.25, 0.3, 0.85, 0.9]);
    const descending = summarizeScoreDistribution([0.9, 0.85, 0.3, 0.25]);
    expect(ascending).toEqual(descending);
  });

  // Below the minimum the gap is not a signal, and reporting a threshold anyway
  // would invite a rule to be chosen on two data points.
  test("too few scores report no gap threshold", () => {
    const belowMinimum = Array.from(
      { length: EVAL_LARGEST_GAP_MIN_SCORES - 1 },
      (_, index) => 1 - index / 10,
    );
    expect(summarizeScoreDistribution(belowMinimum).largestGapThreshold).toBe(
      null,
    );
  });

  test("an empty input summarises to zeroes and no threshold", () => {
    const summary = summarizeScoreDistribution([]);
    expect(summary.count).toBe(0);
    expect(summary.mean).toBe(0);
    expect(summary.largestGapThreshold).toBe(null);
  });

  // The finding this exists to re-test at real sample size: reranker scores
  // compressed into 0.198-0.523 rather than spanning the full 0..1 range.
  test("a compressed range is visible in min and max rather than in the gap", () => {
    const summary = summarizeScoreDistribution([0.198, 0.428, 0.523, 0.31]);
    expect(summary.max - summary.min).toBeLessThan(0.4);
    expect(summary.largestGapThreshold).not.toBe(null);
  });

  test("the input array is not mutated", () => {
    const scores = [0.9, 0.1, 0.5];
    summarizeScoreDistribution(scores);
    expect(scores).toEqual([0.9, 0.1, 0.5]);
  });
});
