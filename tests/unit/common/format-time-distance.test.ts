import { describe, expect, test } from "vitest";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FROM = new Date("2026-09-23T12:00:00Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatTimeDistance", () => {
  test.each([
    ["2026-09-23T12:00:10Z", "10 seconds"],
    ["2026-09-23T12:01:59Z", "1 minute"],
    ["2026-09-23T12:45:59Z", "45 minutes"],
    ["2026-09-23T13:00:00Z", "1 hour"],
    ["2026-09-24T11:59:59Z", "23 hours"],
    ["2026-09-24T12:00:00Z", "1 day"],
    ["2026-09-30T11:00:00Z", "6 days"],
    ["2026-11-10T12:00:00Z", "1 month"],
  ])("to %s reads as %s", (to, expected) => {
    expect(formatTimeDistance({ from: FROM, to: new Date(to) })).toBe(expected);
  });

  test("the direction does not change the distance", () => {
    const later = new Date("2026-09-25T12:00:00Z");
    expect(formatTimeDistance({ from: later, to: FROM })).toBe("2 days");
  });
});
