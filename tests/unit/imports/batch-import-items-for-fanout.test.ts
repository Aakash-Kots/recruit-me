import { describe, expect, test } from "vitest";
import { GITHUB_IMPORT_FANOUT_SLICE_SIZE } from "@/lib/constants/github";
import { batchImportItemsForFanout } from "@/lib/helpers/imports/batch-import-items-for-fanout";
import type { PendingImportItem } from "@/lib/types/imports";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildItems(count: number): PendingImportItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `item_${index}`,
    login: `login-${index}`,
  }));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("batchImportItemsForFanout", () => {
  test("returns no slices for an empty batch", () => {
    expect(batchImportItemsForFanout([])).toEqual([]);
  });

  test("keeps a batch smaller than one slice in a single slice", () => {
    const slices = batchImportItemsForFanout(buildItems(3));

    expect(slices).toHaveLength(1);
    expect(slices[0]).toHaveLength(3);
  });

  test("fills whole slices exactly when the count divides evenly", () => {
    const slices = batchImportItemsForFanout(
      buildItems(GITHUB_IMPORT_FANOUT_SLICE_SIZE * 3),
    );

    expect(slices).toHaveLength(3);
    for (const slice of slices) {
      expect(slice).toHaveLength(GITHUB_IMPORT_FANOUT_SLICE_SIZE);
    }
  });

  test("puts the remainder in a final short slice", () => {
    const slices = batchImportItemsForFanout(
      buildItems(GITHUB_IMPORT_FANOUT_SLICE_SIZE + 2),
    );

    expect(slices).toHaveLength(2);
    expect(slices[1]).toHaveLength(2);
  });

  // The workflow derives step ids from this order, and Inngest memoizes by step
  // id, so a reordering here would desynchronise every replay.
  test("preserves order and drops nothing", () => {
    const items = buildItems(GITHUB_IMPORT_FANOUT_SLICE_SIZE * 2 + 1);

    expect(batchImportItemsForFanout(items).flat()).toEqual(items);
  });
});
