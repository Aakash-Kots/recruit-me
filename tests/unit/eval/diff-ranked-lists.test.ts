import { describe, expect, test } from "vitest";
import { diffRankedLists } from "@/lib/helpers/eval/diff-ranked-lists";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("diffRankedLists", () => {
  test("two identical lists differ in nothing", () => {
    const diff = diffRankedLists(["a", "b"], ["a", "b"]);
    expect(diff.addedIds).toEqual([]);
    expect(diff.removedIds).toEqual([]);
    expect(diff.movedIds).toEqual([]);
    expect(diff.overlap).toBe(1);
  });

  test("an id only in the second list is added", () => {
    expect(diffRankedLists(["a"], ["a", "b"]).addedIds).toEqual(["b"]);
  });

  test("an id only in the first list is removed", () => {
    expect(diffRankedLists(["a", "b"], ["a"]).removedIds).toEqual(["b"]);
  });

  // Positive means the id moved towards the top, which is the direction that
  // matters when reading whether a constant change helped or hurt.
  test("a promotion reports a positive delta", () => {
    const diff = diffRankedLists(["a", "b"], ["b", "a"]);
    expect(diff.movedIds).toContainEqual({ id: "b", positionDelta: 1 });
    expect(diff.movedIds).toContainEqual({ id: "a", positionDelta: -1 });
  });

  test("an id that kept its position is not reported as moved", () => {
    const diff = diffRankedLists(["a", "b", "c"], ["a", "c", "b"]);
    expect(diff.movedIds.map((moved) => moved.id)).not.toContain("a");
  });

  test("an added id is not also reported as moved", () => {
    const diff = diffRankedLists(["a"], ["new", "a"]);
    expect(diff.movedIds.map((moved) => moved.id)).toEqual(["a"]);
  });

  // Against the shorter list, so a run that returned fewer results is not
  // credited with perfect overlap for the handful it did return.
  test("overlap is measured against the shorter list", () => {
    expect(diffRankedLists(["a", "b", "c"], ["a"]).overlap).toBe(1);
    expect(diffRankedLists(["a"], ["a", "b", "c"]).overlap).toBe(1);
    expect(diffRankedLists(["a", "b"], ["a", "x"]).overlap).toBe(0.5);
  });

  test("two empty lists overlap completely", () => {
    expect(diffRankedLists([], []).overlap).toBe(1);
  });

  test("a wholly replaced list overlaps not at all", () => {
    const diff = diffRankedLists(["a", "b"], ["x", "y"]);
    expect(diff.overlap).toBe(0);
    expect(diff.addedIds).toEqual(["x", "y"]);
    expect(diff.removedIds).toEqual(["a", "b"]);
  });

  test("the input lists are not mutated", () => {
    const before = ["a", "b"];
    const after = ["b", "a"];
    diffRankedLists(before, after);
    expect(before).toEqual(["a", "b"]);
    expect(after).toEqual(["b", "a"]);
  });
});
