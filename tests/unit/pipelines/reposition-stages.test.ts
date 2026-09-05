import { describe, expect, test } from "vitest";
import { repositionStages } from "@/lib/helpers/pipelines/reposition-stages";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("repositionStages", () => {
  test("spaces positions in steps, preserving order", () => {
    expect(
      repositionStages([{ name: "a" }, { name: "b" }, { name: "c" }]),
    ).toEqual([
      { name: "a", position: 1000 },
      { name: "b", position: 2000 },
      { name: "c", position: 3000 },
    ]);
  });

  test("returns nothing for an empty list", () => {
    expect(repositionStages([])).toEqual([]);
  });

  test("leaves the input untouched", () => {
    const stages = [{ name: "a" }];
    repositionStages(stages);
    expect(stages).toEqual([{ name: "a" }]);
  });
});
