// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The middle value of a list of numbers, the mean of the middle two for an even count, or null when empty. */
export function computeMedian(values: readonly number[]): number | null {
  const sorted = values.toSorted((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  if (upper === undefined) return null;
  if (sorted.length % 2 === 1) return upper;
  return ((sorted[middle - 1] ?? upper) + upper) / 2;
}
