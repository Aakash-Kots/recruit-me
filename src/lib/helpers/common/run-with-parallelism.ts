// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunWithParallelismInput<TItem> = {
  items: readonly TItem[];
  limit: number;
  /** Handles its own failure; a rejection stops that lane's later items. */
  run: (item: TItem) => Promise<void>;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Runs `run` over every item in order, with at most `limit` in flight at once. */
export async function runWithParallelism<TItem>({
  items,
  limit,
  run,
}: RunWithParallelismInput<TItem>): Promise<void> {
  let nextIndex = 0;
  const runLane = async () => {
    while (nextIndex < items.length) {
      const item = items[nextIndex];
      nextIndex += 1;
      if (item !== undefined) await run(item);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, runLane),
  );
}
