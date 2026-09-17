import { describe, expect, test } from "vitest";
import { roundUpToZonedHour } from "@/lib/helpers/assessments/round-up-to-zoned-hour";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("roundUpToZonedHour", () => {
  test("leaves an on-the-hour instant unchanged", () => {
    const instant = new Date("2026-01-01T00:00:00.000Z");
    expect(roundUpToZonedHour({ instant, timeZone: "UTC" }).toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
  });

  test("rounds one millisecond past the hour up to the next hour", () => {
    expect(
      roundUpToZonedHour({
        instant: new Date("2026-01-01T00:00:00.001Z"),
        timeZone: "UTC",
      }).toISOString(),
    ).toBe("2026-01-01T01:00:00.000Z");
  });

  test("handles a half-hour offset (Asia/Kolkata)", () => {
    // 10:15Z is 15:45 IST; the next whole hour is 16:00 IST, which is 10:30Z.
    expect(
      roundUpToZonedHour({
        instant: new Date("2026-06-10T10:15:00.000Z"),
        timeZone: "Asia/Kolkata",
      }).toISOString(),
    ).toBe("2026-06-10T10:30:00.000Z");
  });

  test("handles a quarter-hour offset (Asia/Kathmandu)", () => {
    // 10:00Z is 15:45 NPT; the next whole hour is 16:00 NPT, which is 10:15Z.
    expect(
      roundUpToZonedHour({
        instant: new Date("2026-01-01T10:00:00.000Z"),
        timeZone: "Asia/Kathmandu",
      }).toISOString(),
    ).toBe("2026-01-01T10:15:00.000Z");
  });

  test("rounds across a spring-forward gap (America/New_York, 2026-03-08)", () => {
    // 01:30 EST (06:30Z) has no local 02:00; the next hour is 03:00 EDT (07:00Z).
    expect(
      roundUpToZonedHour({
        instant: new Date("2026-03-08T06:30:00.000Z"),
        timeZone: "America/New_York",
      }).toISOString(),
    ).toBe("2026-03-08T07:00:00.000Z");
  });

  test("rounds across a fall-back overlap, first (EDT) 01:30 occurrence (America/New_York, 2026-11-01)", () => {
    // 01:30 EDT (05:30Z); the next hour is the repeated 01:00, now EST (06:00Z).
    expect(
      roundUpToZonedHour({
        instant: new Date("2026-11-01T05:30:00.000Z"),
        timeZone: "America/New_York",
      }).toISOString(),
    ).toBe("2026-11-01T06:00:00.000Z");
  });

  test("keeps the first 01:00 of a fall-back overlap unchanged (America/New_York, 2026-11-01)", () => {
    // 01:00 EDT (05:00Z) is already on the hour.
    expect(
      roundUpToZonedHour({
        instant: new Date("2026-11-01T05:00:00.000Z"),
        timeZone: "America/New_York",
      }).toISOString(),
    ).toBe("2026-11-01T05:00:00.000Z");
  });

  test("rounds across a fall-back overlap, second (EST) 01:30 occurrence (America/New_York, 2026-11-01)", () => {
    // 01:30 EST (06:30Z); the next hour is 02:00 EST (07:00Z).
    expect(
      roundUpToZonedHour({
        instant: new Date("2026-11-01T06:30:00.000Z"),
        timeZone: "America/New_York",
      }).toISOString(),
    ).toBe("2026-11-01T07:00:00.000Z");
  });
});
