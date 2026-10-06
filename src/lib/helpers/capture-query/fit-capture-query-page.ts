import type { FittedCaptureQueryPage } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FitCaptureQueryPageInput<Item> = {
  items: readonly Item[];
  /** Each item's own cursor, by index. */
  cursors: readonly string[];
  /** The cursor after the last item, or null when the list ends there. */
  nextCursor: string | null;
  budgetChars: number;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An item sits in the result as nested JSON, so it costs its serialised length
// plus the comma between items.
/** The leading items whose JSON fits a budget; past the first dropped one, paging resumes at it. */
export function fitCaptureQueryPage<Item>({
  items,
  cursors,
  nextCursor,
  budgetChars,
}: FitCaptureQueryPageInput<Item>): FittedCaptureQueryPage<Item> {
  let usedChars = 0;
  const overflowAt = items.findIndex((item) => {
    usedChars += JSON.stringify(item).length + 1;
    return usedChars > budgetChars;
  });
  if (overflowAt === -1) return { items: [...items], nextCursor };
  return {
    items: items.slice(0, overflowAt),
    nextCursor: cursors[overflowAt] ?? nextCursor,
  };
}
