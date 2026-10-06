import { describe, expect, test } from "vitest";
import { fitCaptureQueryPage } from "@/lib/helpers/capture-query/fit-capture-query-page";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ITEMS = [
  { text: "a".repeat(40) },
  { text: "b".repeat(40) },
  { text: "c".repeat(40) },
];
const CURSORS = ["cursor-a", "cursor-b", "cursor-c"];
const ITEM_CHARS = JSON.stringify(ITEMS[0]).length + 1;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("fitCaptureQueryPage", () => {
  test("a page that fits keeps every item and the page's own cursor", () => {
    expect(
      fitCaptureQueryPage({
        items: ITEMS,
        cursors: CURSORS,
        nextCursor: "cursor-next",
        budgetChars: ITEM_CHARS * 3,
      }),
    ).toEqual({ items: ITEMS, nextCursor: "cursor-next" });
  });

  test("an over-budget page stops at the first item that overflows and resumes from it", () => {
    expect(
      fitCaptureQueryPage({
        items: ITEMS,
        cursors: CURSORS,
        nextCursor: null,
        budgetChars: ITEM_CHARS * 2,
      }),
    ).toEqual({ items: ITEMS.slice(0, 2), nextCursor: "cursor-c" });
  });

  test("items without cursors fall back to the page's cursor", () => {
    expect(
      fitCaptureQueryPage({
        items: ITEMS,
        cursors: [],
        nextCursor: null,
        budgetChars: ITEM_CHARS,
      }),
    ).toEqual({ items: ITEMS.slice(0, 1), nextCursor: null });
  });
});
