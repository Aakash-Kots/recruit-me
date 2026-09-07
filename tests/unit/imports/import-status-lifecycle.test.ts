import { describe, expect, test } from "vitest";
import {
  ACTIVE_IMPORT_BATCH_STATUSES,
  TERMINAL_IMPORT_ITEM_STATUSES,
  UNFINISHED_IMPORT_ITEM_STATUSES,
} from "@/lib/constants/imports";
import {
  GithubImportBatchStatus,
  GithubImportItemStatus,
} from "@/lib/enums/imports";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

// These sets decide which items the fan-out picks up and which the outcome
// writer may still move. A status belonging to both, or to neither, is how a
// batch silently strands, so the partition is asserted rather than assumed.
describe("import item lifecycle", () => {
  test("every item status is classified exactly once", () => {
    const classified = [
      ...UNFINISHED_IMPORT_ITEM_STATUSES,
      ...TERMINAL_IMPORT_ITEM_STATUSES,
    ];

    expect([...classified].sort()).toEqual(
      Object.values(GithubImportItemStatus).sort(),
    );
    expect(new Set(classified).size).toBe(classified.length);
  });

  test("an item the fan-out picks up is one the outcome writer may still move", () => {
    for (const status of UNFINISHED_IMPORT_ITEM_STATUSES) {
      expect(TERMINAL_IMPORT_ITEM_STATUSES).not.toContain(status);
    }
  });

  test("a terminal item has already been counted and is never re-listed", () => {
    for (const status of TERMINAL_IMPORT_ITEM_STATUSES) {
      expect(UNFINISHED_IMPORT_ITEM_STATUSES).not.toContain(status);
    }
  });
});

describe("import batch lifecycle", () => {
  test("every batch status is either active or terminal, never both", () => {
    const terminal = Object.values(GithubImportBatchStatus).filter(
      (status) => !ACTIVE_IMPORT_BATCH_STATUSES.includes(status),
    );

    expect(terminal).toEqual([
      GithubImportBatchStatus.Completed,
      GithubImportBatchStatus.Failed,
    ]);
    expect(ACTIVE_IMPORT_BATCH_STATUSES).toEqual([
      GithubImportBatchStatus.Pending,
      GithubImportBatchStatus.Running,
    ]);
  });
});
