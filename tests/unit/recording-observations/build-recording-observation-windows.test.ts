import { describe, expect, test } from "vitest";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { buildRecordingObservationWindows } from "@/lib/helpers/recording-observations/build-recording-observation-windows";
import {
  at,
  contiguousSegments,
  segment,
} from "./_recording-observation-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRecordingObservationWindows", () => {
  test("cuts contiguous footage every five clips and keeps a short tail", () => {
    const windows = buildRecordingObservationWindows({
      segments: contiguousSegments(12),
    });

    expect(
      windows.map((window) => ({
        key: window.key,
        ordinal: window.ordinal,
        clips: window.clips.map((clip) => `${clip.index}:${clip.segmentId}`),
      })),
    ).toEqual([
      {
        key: "seg_0",
        ordinal: 1,
        clips: ["1:seg_0", "2:seg_1", "3:seg_2", "4:seg_3", "5:seg_4"],
      },
      {
        key: "seg_5",
        ordinal: 2,
        clips: ["1:seg_5", "2:seg_6", "3:seg_7", "4:seg_8", "5:seg_9"],
      },
      { key: "seg_10", ordinal: 3, clips: ["1:seg_10", "2:seg_11"] },
    ]);
    expect(windows[0]?.startedAt).toEqual(at(0));
    expect(windows[0]?.endedAt).toEqual(at(300));
  });

  test("a gap wider than the tolerance opens a new window", () => {
    const windows = buildRecordingObservationWindows({
      segments: [
        segment({ id: "a", start: 0 }),
        segment({ id: "b", start: 62 }),
        segment({ id: "c", start: 127 }),
      ],
    });

    expect(windows.map((window) => window.clips.map((clip) => clip.segmentId))).toEqual([
      ["a", "b"],
      ["c"],
    ]);
  });

  test("a new take opens a new window even when it follows on directly", () => {
    const windows = buildRecordingObservationWindows({
      segments: [
        segment({ id: "a", start: 0, recordingId: "rec_1" }),
        segment({ id: "b", start: 60, recordingId: "rec_2" }),
      ],
    });

    expect(windows.map((window) => window.key)).toEqual(["a", "b"]);
  });

  test("camera and unfinished segments are left out and input order doesn't matter", () => {
    const windows = buildRecordingObservationWindows({
      segments: [
        segment({ id: "b", start: 60 }),
        segment({ id: "cam", start: 0, stream: AssessmentRecordingStream.Camera }),
        segment({
          id: "pending",
          start: 120,
          status: AssessmentRecordingSegmentStatus.Pending,
        }),
        segment({ id: "a", start: 0 }),
      ],
    });

    expect(windows.map((window) => window.clips.map((clip) => clip.segmentId))).toEqual([
      ["a", "b"],
    ]);
  });

  test("no footage means no windows", () => {
    expect(buildRecordingObservationWindows({ segments: [] })).toEqual([]);
  });
});
