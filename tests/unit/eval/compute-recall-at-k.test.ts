import { describe, expect, test } from "vitest";
import { computeRecallAtK } from "@/lib/helpers/eval/compute-recall-at-k";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeRecallAtK", () => {
  test("retrieving the whole truth set scores 1", () => {
    expect(computeRecallAtK(["a", "b"], ["a", "b"], 10)).toBe(1);
  });

  test("retrieving half of it scores 0.5", () => {
    expect(computeRecallAtK(["a", "x"], ["a", "b"], 10)).toBe(0.5);
  });

  test("retrieving none of it scores 0", () => {
    expect(computeRecallAtK(["x", "y"], ["a", "b"], 10)).toBe(0);
  });

  // Recall is about what was found, not about how much noise came with it —
  // that is precision's job, and conflating them hides an under-returning index.
  test("extra results beyond the truth set do not lower recall", () => {
    expect(computeRecallAtK(["a", "b", "noise"], ["a", "b"], 10)).toBe(1);
  });

  test("only the first `depth` results count as retrieved", () => {
    expect(computeRecallAtK(["filler", "a"], ["a"], 1)).toBe(0);
    expect(computeRecallAtK(["filler", "a"], ["a"], 2)).toBe(1);
  });

  test("order within the depth window does not matter", () => {
    expect(computeRecallAtK(["b", "a"], ["a", "b"], 10)).toBe(
      computeRecallAtK(["a", "b"], ["a", "b"], 10),
    );
  });

  // An empty truth set is the empty-by-design corpus: nothing was there to be
  // lost, so nothing was lost. Returning 0 here would report a failure that a
  // caller would then have to special-case back out.
  test("an empty truth set scores 1", () => {
    expect(computeRecallAtK([], [], 10)).toBe(1);
    expect(computeRecallAtK(["anyone"], [], 10)).toBe(1);
  });

  test("a duplicated truth id is counted once", () => {
    expect(computeRecallAtK(["a"], ["a", "a"], 10)).toBe(1);
  });

  test("retrieving nothing against a non-empty truth set scores 0", () => {
    expect(computeRecallAtK([], ["a"], 10)).toBe(0);
  });
});
