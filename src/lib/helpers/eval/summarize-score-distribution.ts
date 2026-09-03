import { EVAL_LARGEST_GAP_MIN_SCORES } from "@/lib/constants/eval";
import type { ScoreDistributionSummary } from "@/lib/types/eval";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An absolute threshold assumes the scores span the range it was set against;
// min, max, and the largest gap are what say whether they actually do.
/**
 * Describe the shape of one assertion's reranker scores. The largest gap is
 * where a relative rule would cut, reported so it can be compared to the live
 * absolute threshold without running a selection.
 */
export function summarizeScoreDistribution(
  scores: number[],
): ScoreDistributionSummary {
  if (scores.length === 0) {
    return {
      count: 0,
      min: 0,
      max: 0,
      mean: 0,
      standardDeviation: 0,
      largestGap: 0,
      largestGapThreshold: null,
    };
  }

  const mean = scores.reduce((total, score) => total + score, 0) / scores.length;
  const variance =
    scores.reduce((total, score) => total + (score - mean) ** 2, 0) /
    scores.length;

  const descending = [...scores].sort((left, right) => right - left);

  let largestGap = 0;
  let largestGapThreshold: number | null = null;

  if (descending.length >= EVAL_LARGEST_GAP_MIN_SCORES) {
    for (let position = 0; position < descending.length - 1; position += 1) {
      const current = descending[position];
      const next = descending[position + 1];
      if (current === undefined || next === undefined) continue;

      if (current - next > largestGap) {
        largestGap = current - next;
        // The lowest score a largest-gap rule would keep, so this reads as a
        // threshold directly comparable to SEARCH_CLAIM_RELEVANCE_MIN_SCORE.
        largestGapThreshold = current;
      }
    }
  }

  return {
    count: scores.length,
    min: Math.min(...scores),
    max: Math.max(...scores),
    mean,
    standardDeviation: Math.sqrt(variance),
    largestGap,
    largestGapThreshold,
  };
}
