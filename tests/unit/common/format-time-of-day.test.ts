import { describe, expect, test } from "vitest";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatTimeOfDay", () => {
  test("reads just the wall-clock time with its zone", () => {
    expect(
      formatTimeOfDay({
        value: new Date("2026-09-22T21:32:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe("2:32 PM PDT");
  });

  test("reads the time in the zone given", () => {
    expect(
      formatTimeOfDay({
        value: new Date("2026-09-22T21:32:00.000Z"),
        timeZone: "UTC",
      }),
    ).toBe("9:32 PM UTC");
  });
});
