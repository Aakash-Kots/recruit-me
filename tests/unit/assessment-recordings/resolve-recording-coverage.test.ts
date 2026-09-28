import { describe, expect, test } from "vitest";
import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import { resolveRecordingCoverage } from "@/lib/helpers/assessment-recordings/resolve-recording-coverage";
import type { RecordingSpan } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const windowStartMs = Date.parse("2026-01-01T10:00:00.000Z");
const MINUTE_MS = 60_000;

function spanAt(startMinute: number, endMinute: number): RecordingSpan {
  return {
    startedAt: new Date(windowStartMs + startMinute * MINUTE_MS),
    endedAt: new Date(windowStartMs + endMinute * MINUTE_MS),
  };
}

const clockWindow = spanAt(0, 10);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveRecordingCoverage", () => {
  test("covers the whole window with no gaps", () => {
    const coverage = resolveRecordingCoverage({
      clockWindow,
      spans: [spanAt(0, 5), spanAt(5, 10)],
    });
    expect(coverage).toEqual({
      windowMs: 10 * MINUTE_MS,
      coveredMs: 10 * MINUTE_MS,
      coverageRatio: 1,
      gaps: [],
    });
  });

  test("reports a gap in the middle of the window", () => {
    const coverage = resolveRecordingCoverage({
      clockWindow,
      spans: [spanAt(0, 3), spanAt(6, 10)],
    });
    expect(coverage.coveredMs).toBe(7 * MINUTE_MS);
    expect(coverage.coverageRatio).toBeCloseTo(0.7);
    expect(coverage.gaps).toEqual([spanAt(3, 6)]);
  });

  test("bridges a rotation seam shorter than the tolerance", () => {
    const seamEnd = new Date(
      windowStartMs + 5 * MINUTE_MS + ASSESSMENT_RECORDING_GAP_TOLERANCE_MS,
    );
    const coverage = resolveRecordingCoverage({
      clockWindow,
      spans: [spanAt(0, 5), { startedAt: seamEnd, endedAt: spanAt(0, 10).endedAt }],
    });
    expect(coverage.gaps).toEqual([]);
    expect(coverage.coverageRatio).toBe(1);
  });

  test("snaps spans that stop just short of the window's edges", () => {
    const coverage = resolveRecordingCoverage({
      clockWindow,
      spans: [
        {
          startedAt: new Date(windowStartMs + 1_000),
          endedAt: new Date(windowStartMs + 10 * MINUTE_MS - 1_000),
        },
      ],
    });
    expect(coverage.gaps).toEqual([]);
    expect(coverage.coveredMs).toBe(10 * MINUTE_MS);
  });

  test("merges overlapping takes without double counting", () => {
    const coverage = resolveRecordingCoverage({
      clockWindow,
      spans: [spanAt(0, 6), spanAt(4, 8)],
    });
    expect(coverage.coveredMs).toBe(8 * MINUTE_MS);
    expect(coverage.gaps).toEqual([spanAt(8, 10)]);
  });

  test("clamps spans that run outside the window", () => {
    const coverage = resolveRecordingCoverage({
      clockWindow,
      spans: [spanAt(-5, 2), spanAt(9, 15)],
    });
    expect(coverage.coveredMs).toBe(3 * MINUTE_MS);
    expect(coverage.gaps).toEqual([spanAt(2, 9)]);
  });

  test("reports the whole window as a gap when nothing was recorded", () => {
    const coverage = resolveRecordingCoverage({ clockWindow, spans: [] });
    expect(coverage.coveredMs).toBe(0);
    expect(coverage.coverageRatio).toBe(0);
    expect(coverage.gaps).toEqual([clockWindow]);
  });

  test("is empty for a zero-length window", () => {
    expect(
      resolveRecordingCoverage({ clockWindow: spanAt(5, 5), spans: [spanAt(0, 10)] }),
    ).toEqual({ windowMs: 0, coveredMs: 0, coverageRatio: 0, gaps: [] });
  });
});
