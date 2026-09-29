import { describe, expect, test } from "vitest";
import { formatRecordingOffset } from "@/lib/helpers/assessment-recordings/format-recording-offset";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CLOCK_STARTED_AT = new Date("2026-09-29T10:00:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The offset label for an instant `ms` after the clock starts. */
function formatAfter(ms: number): string {
  return formatRecordingOffset({
    at: new Date(CLOCK_STARTED_AT.getTime() + ms),
    clockStartedAt: CLOCK_STARTED_AT,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatRecordingOffset", () => {
  test("floors to the whole second the recording has reached", () => {
    expect(formatAfter(65_999)).toBe("01:05");
  });

  test("lets minutes run past an hour instead of rolling over", () => {
    expect(formatAfter(95 * 60_000 + 7_000)).toBe("95:07");
  });

  test("reads an instant before the clock as the start", () => {
    expect(formatAfter(-5_000)).toBe("00:00");
  });
});
