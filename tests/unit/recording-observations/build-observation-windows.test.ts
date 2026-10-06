import { describe, expect, test } from "vitest";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { buildObservationWindows } from "@/lib/helpers/recording-observations/build-observation-windows";
import type { MediaCoverageRow } from "@/lib/types/capture";
import type {
  RecordingObservationSegment,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";
import { at, coverage } from "../capture-query/_capture-view-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SegmentInput = {
  id: string;
  /** Seconds after the fixture epoch the one-minute segment starts. */
  start: number;
  recordingId?: string;
  stream?: AssessmentRecordingStream;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WHOLE_SESSION: readonly MediaCoverageRow[] = [
  coverage({ id: "screen", start: 0, end: 3_600 }),
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A one-minute uploaded segment. */
function segment({
  id,
  start,
  recordingId = "recording-1",
  stream = AssessmentRecordingStream.Screen,
}: SegmentInput): RecordingObservationSegment {
  return {
    id,
    recordingId,
    stream,
    status: AssessmentRecordingSegmentStatus.Uploaded,
    storageKey: `recordings/${recordingId}/${id}.webm`,
    mimeType: "video/webm",
    startedAt: at(start),
    endedAt: at(start + 60),
  };
}

/** A run of back-to-back one-minute segments from the fixture epoch. */
function contiguousSegments(count: number): RecordingObservationSegment[] {
  return Array.from({ length: count }, (_, index) =>
    segment({ id: `seg_${index}`, start: index * 60 }),
  );
}

/** Each window as its key and its clips' segment ids. */
function summarize(
  windows: readonly RecordingObservationWindow[],
): Record<string, string[]> {
  return Object.fromEntries(
    windows.map((window) => [
      window.key,
      window.clips.map((clip) => `${clip.index}:${clip.segmentId}`),
    ]),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildObservationWindows", () => {
  test("cuts one covered stretch into windows of five clips with a short tail", () => {
    const windows = buildObservationWindows({
      mediaCoverage: WHOLE_SESSION,
      segments: contiguousSegments(12),
    });

    expect(summarize(windows)).toEqual({
      W1: ["1:seg_0", "2:seg_1", "3:seg_2", "4:seg_3", "5:seg_4"],
      W2: ["1:seg_5", "2:seg_6", "3:seg_7", "4:seg_8", "5:seg_9"],
      W3: ["1:seg_10", "2:seg_11"],
    });
    expect(windows.map((window) => window.ordinal)).toEqual([1, 2, 3]);
    expect(windows[0]?.startedAt).toEqual(at(0));
    expect(windows[0]?.endedAt).toEqual(at(300));
  });

  test("a gap between segments and a new take each end a window", () => {
    const windows = buildObservationWindows({
      mediaCoverage: [
        ...WHOLE_SESSION,
        coverage({
          id: "take-2",
          recordingId: "recording-2",
          start: 0,
          end: 3_600,
        }),
      ],
      segments: [
        segment({ id: "a", start: 0 }),
        segment({ id: "b", start: 62 }),
        segment({ id: "c", start: 127 }),
        segment({ id: "d", start: 187, recordingId: "recording-2" }),
      ],
    });

    expect(summarize(windows)).toEqual({
      W1: ["1:a", "2:b"],
      W2: ["1:c"],
      W3: ["1:d"],
    });
  });

  test("a recording gap in the coverage ends a window, and footage outside coverage is left out", () => {
    const windows = buildObservationWindows({
      mediaCoverage: [
        coverage({ id: "first", start: 0, end: 120 }),
        coverage({ id: "gap", start: 120, end: 180, covered: false }),
        coverage({ id: "second", start: 180, end: 300 }),
      ],
      segments: [
        segment({ id: "a", start: 0 }),
        segment({ id: "b", start: 60 }),
        segment({ id: "in-gap", start: 120 }),
        segment({ id: "c", start: 180 }),
        segment({ id: "past-coverage", start: 300 }),
      ],
    });

    expect(summarize(windows)).toEqual({
      W1: ["1:a", "2:b"],
      W2: ["1:c"],
    });
  });

  test("ignores camera footage and camera coverage", () => {
    const windows = buildObservationWindows({
      mediaCoverage: [
        ...WHOLE_SESSION,
        coverage({
          id: "camera",
          start: 0,
          end: 3_600,
          stream: AssessmentRecordingStream.Camera,
        }),
      ],
      segments: [
        segment({
          id: "cam",
          start: 0,
          stream: AssessmentRecordingStream.Camera,
        }),
        segment({ id: "screen", start: 0 }),
      ],
    });

    expect(summarize(windows)).toEqual({ W1: ["1:screen"] });
  });

  test("cuts the same keys whatever order its inputs arrive in", () => {
    const segments = contiguousSegments(7);
    const first = buildObservationWindows({
      mediaCoverage: WHOLE_SESSION,
      segments,
    });
    const second = buildObservationWindows({
      mediaCoverage: WHOLE_SESSION,
      segments: segments.toReversed(),
    });

    expect(second).toEqual(first);
  });

  test("no footage means no windows", () => {
    expect(
      buildObservationWindows({ mediaCoverage: WHOLE_SESSION, segments: [] }),
    ).toEqual([]);
  });
});
