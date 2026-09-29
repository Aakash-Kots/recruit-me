import { describe, expect, test } from "vitest";
import { toRate } from "@/lib/helpers/common/to-rate";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toRate", () => {
  test("is null when the whole is zero", () => {
    expect(toRate(0, 0)).toBeNull();
  });

  test("is the part's share of the whole", () => {
    expect(toRate(1, 4)).toBe(0.25);
  });

  test("is zero, not null, when the part is empty but the whole is not", () => {
    expect(toRate(0, 3)).toBe(0);
  });
});
