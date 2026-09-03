// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The truth set is whatever the caller passes: the exact scan's output for the
// brute-force check, the union of both raw paths for fusion preservation, or
// human labels for label recall. All three are the same arithmetic.
/**
 * Share of a truth set that survived into the first `depth` results, in 0..1.
 * An empty truth set returns 1 — nothing was there to be lost.
 */
export function computeRecallAtK(
  rankedIds: string[],
  truthIds: string[],
  depth: number,
): number {
  if (truthIds.length === 0) return 1;

  const retrieved = new Set(rankedIds.slice(0, depth));
  const found = new Set(truthIds).size;
  const hits = [...new Set(truthIds)].filter((id) => retrieved.has(id)).length;

  return hits / found;
}
