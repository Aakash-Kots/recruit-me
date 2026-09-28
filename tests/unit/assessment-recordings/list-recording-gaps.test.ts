import { describe, expect, test } from "vitest";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingStatus,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import { listRecordingGaps } from "@/lib/helpers/assessment-recordings/list-recording-gaps";
import type {
  RecordingPlaybackTake,
  RecordingSpan,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const windowStartMs = Date.parse("2026-01-01T10:00:00.000Z");
const MINUTE_MS = 60_000;

function at(minute: number): Date {
  return new Date(windowStartMs + minute * MINUTE_MS);
}

function spanAt(startMinute: number, endMinute: number): RecordingSpan {
  return { startedAt: at(startMinute), endedAt: at(endMinute) };
}

function takeAt(
  startMinute: number,
  endMinute: number | null,
  endReason: AssessmentRecordingEndReason | null,
): RecordingPlaybackTake {
  return {
    id: `take-${startMinute}`,
    status:
      endMinute === null
        ? AssessmentRecordingStatus.Recording
        : AssessmentRecordingStatus.Ended,
    startedAt: at(startMinute),
    endedAt: endMinute === null ? null : at(endMinute),
    endReason,
  };
}

const clockWindow = spanAt(0, 60);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listRecordingGaps", () => {
  test.each([
    [AssessmentRecordingEndReason.ShareStopped, RecordingGapReason.ShareStopped],
    [AssessmentRecordingEndReason.DeviceLost, RecordingGapReason.DeviceLost],
    [AssessmentRecordingEndReason.PageClosed, RecordingGapReason.PageClosed],
    [AssessmentRecordingEndReason.Completed, RecordingGapReason.NotUploaded],
    [
      AssessmentRecordingEndReason.UploadWindowClosed,
      RecordingGapReason.NotUploaded,
    ],
  ])("explains a gap after a take ended with %s", (endReason, expected) => {
    const [gap] = listRecordingGaps({
      gaps: [spanAt(20, 25)],
      takes: [takeAt(0, 20, endReason), takeAt(25, 60, null)],
      clockWindow,
      isUploadWindowOpen: false,
    });
    expect(gap?.reason).toBe(expected);
  });

  test("reads a take's end stamped a moment after its last segment", () => {
    const [gap] = listRecordingGaps({
      gaps: [spanAt(20, 25)],
      takes: [
        takeAt(0, 20.5, AssessmentRecordingEndReason.ShareStopped),
        takeAt(25, 60, null),
      ],
      clockWindow,
      isUploadWindowOpen: false,
    });
    expect(gap?.reason).toBe(RecordingGapReason.ShareStopped);
  });

  test("reads a hole inside a running take as never uploaded", () => {
    const [gap] = listRecordingGaps({
      gaps: [spanAt(20, 25)],
      takes: [takeAt(0, 60, AssessmentRecordingEndReason.Completed)],
      clockWindow,
      isUploadWindowOpen: false,
    });
    expect(gap?.reason).toBe(RecordingGapReason.NotUploaded);
  });

  test("reads a gap before any take as before recording began", () => {
    const [gap] = listRecordingGaps({
      gaps: [spanAt(0, 2)],
      takes: [takeAt(2, 60, AssessmentRecordingEndReason.Completed)],
      clockWindow,
      isUploadWindowOpen: false,
    });
    expect(gap?.reason).toBe(RecordingGapReason.BeforeFirstTake);
  });

  test("reads a trailing gap as still uploading while the window is open", () => {
    const [gap] = listRecordingGaps({
      gaps: [spanAt(59, 60)],
      takes: [takeAt(0, null, null)],
      clockWindow,
      isUploadWindowOpen: true,
    });
    expect(gap?.reason).toBe(RecordingGapReason.StillUploading);
  });

  test("reads a trailing gap as never uploaded once the window closes", () => {
    const [gap] = listRecordingGaps({
      gaps: [spanAt(59, 60)],
      takes: [takeAt(0, 60, AssessmentRecordingEndReason.Completed)],
      clockWindow,
      isUploadWindowOpen: false,
    });
    expect(gap?.reason).toBe(RecordingGapReason.NotUploaded);
  });

  test("carries each gap's span and length", () => {
    expect(
      listRecordingGaps({
        gaps: [spanAt(20, 25)],
        takes: [takeAt(0, 60, null)],
        clockWindow,
        isUploadWindowOpen: false,
      }),
    ).toEqual([
      {
        startedAt: at(20),
        endedAt: at(25),
        durationMs: 5 * MINUTE_MS,
        reason: RecordingGapReason.NotUploaded,
      },
    ]);
  });
});
