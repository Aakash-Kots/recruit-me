import { describe, expect, test } from "vitest";
import { formatPreciseDateTime } from "@/lib/helpers/common/format-precise-date-time";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatPreciseDateTime", () => {
  test("keeps the milliseconds on a 24-hour clock", () => {
    expect(
      formatPreciseDateTime({
        value: new Date("2026-09-10T14:03:27.412Z"),
        timeZone: "UTC",
      }),
    ).toBe("Sep 10, 14:03:27.412");
  });

  test("reads the time in the zone given", () => {
    expect(
      formatPreciseDateTime({
        value: new Date("2026-09-10T00:30:00.005Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe("Sep 9, 17:30:00.005");
  });
});
