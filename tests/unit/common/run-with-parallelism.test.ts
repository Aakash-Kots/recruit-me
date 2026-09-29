import { describe, expect, test } from "vitest";
import { runWithParallelism } from "@/lib/helpers/common/run-with-parallelism";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("runWithParallelism", () => {
  test("runs every item with no more than the limit in flight", async () => {
    const state = { inFlight: 0, peak: 0, finished: [] as number[] };

    await runWithParallelism({
      items: [1, 2, 3, 4, 5, 6, 7],
      limit: 3,
      run: async (item) => {
        state.inFlight += 1;
        state.peak = Math.max(state.peak, state.inFlight);
        await new Promise((resolve) => setTimeout(resolve, 8 - item));
        state.inFlight -= 1;
        state.finished.push(item);
      },
    });

    expect(state.peak).toBe(3);
    expect([...state.finished].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  test("resolves at once for no items", async () => {
    await expect(
      runWithParallelism({ items: [], limit: 3, run: async () => {} }),
    ).resolves.toBeUndefined();
  });
});
