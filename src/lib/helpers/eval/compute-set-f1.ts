// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Sets rather than lists: filter extraction has no ordering to be right or
// wrong about, and a model that returns the same two languages in the other
// order has not made a mistake.
/**
 * Harmonic mean of precision and recall over two unordered sets, in 0..1. Two
 * empty sets score 1: extracting nothing from a query that named nothing is right.
 */
export function computeSetF1(predicted: string[], expected: string[]): number {
  const predictedSet = new Set(predicted);
  const expectedSet = new Set(expected);

  if (predictedSet.size === 0 && expectedSet.size === 0) return 1;

  const truePositives = [...predictedSet].filter((value) =>
    expectedSet.has(value),
  ).length;

  if (truePositives === 0) return 0;

  const precision = truePositives / predictedSet.size;
  const recall = truePositives / expectedSet.size;

  return (2 * precision * recall) / (precision + recall);
}
