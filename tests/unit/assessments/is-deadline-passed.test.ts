import { describe, expect, test } from "vitest";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isDeadlinePassed", () => {
  test("is false before the deadline", () => {
    expect(
      isDeadlinePassed({
        deadline: new Date("2026-01-01T00:00:00.000Z"),
        now: new Date("2025-12-31T23:59:59.999Z"),
      }),
    ).toBe(false);
  });

  test("is true exactly at the deadline", () => {
    expect(
      isDeadlinePassed({
        deadline: new Date("2026-01-01T00:00:00.000Z"),
        now: new Date("2026-01-01T00:00:00.000Z"),
      }),
    ).toBe(true);
  });

  test("is true after the deadline", () => {
    expect(
      isDeadlinePassed({
        deadline: new Date("2026-01-01T00:00:00.000Z"),
        now: new Date("2026-01-01T00:00:00.001Z"),
      }),
    ).toBe(true);
  });
});
