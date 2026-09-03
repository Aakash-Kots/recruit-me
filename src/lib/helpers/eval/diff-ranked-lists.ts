import type { RankedListDiff } from "@/lib/types/eval";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Label-free, which is the point: this says what a constant change did to the
// ordering without anyone having judged anything. On an unlabeled corpus it is
// most of what a diff can honestly report.
/**
 * Compare two ranked lists by membership and position. A positive positionDelta
 * means the id moved up — towards the top, which is the direction that matters.
 */
export function diffRankedLists(
  before: string[],
  after: string[],
): RankedListDiff {
  const beforePositions = new Map(before.map((id, index) => [id, index]));
  const afterPositions = new Map(after.map((id, index) => [id, index]));

  const addedIds = after.filter((id) => !beforePositions.has(id));
  const removedIds = before.filter((id) => !afterPositions.has(id));

  const movedIds = after.flatMap((id, afterIndex) => {
    const beforeIndex = beforePositions.get(id);
    if (beforeIndex === undefined || beforeIndex === afterIndex) return [];
    return [{ id, positionDelta: beforeIndex - afterIndex }];
  });

  // Against the previous list, so this is the share of it that survived. Dividing
  // by the shorter would score a run that dropped two of three a perfect 1.0.
  const commonCount = after.filter((id) => beforePositions.has(id)).length;

  return {
    addedIds,
    removedIds,
    movedIds,
    overlap: before.length === 0 ? 1 : commonCount / before.length,
  };
}
