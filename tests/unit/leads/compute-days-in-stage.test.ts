import { describe, expect, test } from "vitest";
import { computeDaysInStage } from "@/lib/helpers/leads/compute-days-in-stage";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeDaysInStage", () => {
  test("counts zero days for a lead that just arrived", () => {
    const now = new Date("2026-09-04T10:00:00Z");
    expect(computeDaysInStage({ enteredAt: now, now })).toBe(0);
  });

  test("floors a partial day rather than rounding it up", () => {
    expect(
      computeDaysInStage({
        enteredAt: new Date("2026-09-02T10:00:00Z"),
        now: new Date("2026-09-04T09:00:00Z"),
      }),
    ).toBe(1);
  });

  test("counts whole days", () => {
    expect(
      computeDaysInStage({
        enteredAt: new Date("2026-09-01T10:00:00Z"),
        now: new Date("2026-09-04T10:00:00Z"),
      }),
    ).toBe(3);
  });

  test("clamps a clock-skewed future arrival to zero", () => {
    expect(
      computeDaysInStage({
        enteredAt: new Date("2026-09-06T10:00:00Z"),
        now: new Date("2026-09-04T10:00:00Z"),
      }),
    ).toBe(0);
  });
});
