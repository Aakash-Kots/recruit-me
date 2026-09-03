import { EVAL_LARGEST_GAP_MIN_SCORES } from "@/lib/constants/eval";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A relative rule, needing no calibrated scale: whatever range the reranker
// happens to return, the largest step in it is where the relevant scores stop.
/**
 * Indices of the scores above the largest consecutive gap, best first. Too few
 * scores keeps them all — a gap rule over two values is a coin flip, and
 * selecting nothing is the failure this rule exists to avoid.
 */
export function selectByLargestScoreGap(scores: number[]): number[] {
  const ranked = scores
    .map((score, index) => ({ score, index }))
    .sort((left, right) => right.score - left.score);

  if (ranked.length < EVAL_LARGEST_GAP_MIN_SCORES) {
    return ranked.map((entry) => entry.index);
  }

  let cutAfter = 0;
  let largestGap = -Infinity;

  for (let position = 0; position < ranked.length - 1; position += 1) {
    // Both are in range because the loop stops one short of the end, but
    // noUncheckedIndexedAccess cannot see that.
    const current = ranked[position];
    const next = ranked[position + 1];
    if (current === undefined || next === undefined) continue;

    const gap = current.score - next.score;
    if (gap > largestGap) {
      largestGap = gap;
      cutAfter = position;
    }
  }

  return ranked.slice(0, cutAfter + 1).map((entry) => entry.index);
}
