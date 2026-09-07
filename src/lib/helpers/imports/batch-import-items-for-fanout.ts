import { GITHUB_IMPORT_FANOUT_SLICE_SIZE } from "@/lib/constants/github";
import type { PendingImportItem } from "@/lib/types/imports";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split pending items into the fixed-size slices the fan-out processes and
 * pauses between. Order is preserved, because the workflow derives step ids from it.
 */
export function batchImportItemsForFanout(
  items: PendingImportItem[],
): PendingImportItem[][] {
  return Array.from(
    { length: Math.ceil(items.length / GITHUB_IMPORT_FANOUT_SLICE_SIZE) },
    (_, sliceIndex) =>
      items.slice(
        sliceIndex * GITHUB_IMPORT_FANOUT_SLICE_SIZE,
        sliceIndex * GITHUB_IMPORT_FANOUT_SLICE_SIZE + GITHUB_IMPORT_FANOUT_SLICE_SIZE,
      ),
  );
}
