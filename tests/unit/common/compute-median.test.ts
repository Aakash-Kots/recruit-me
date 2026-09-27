import { describe, expect, test } from "vitest";
import { computeMedian } from "@/lib/helpers/common/compute-median";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeMedian", () => {
  test("is null for no values", () => {
    expect(computeMedian([])).toBeNull();
  });

  test("takes the middle of an odd count, whatever the order", () => {
    expect(computeMedian([9, 1, 5])).toBe(5);
  });

  test("averages the middle two of an even count", () => {
    expect(computeMedian([4, 1, 3, 2])).toBe(2.5);
  });
});
