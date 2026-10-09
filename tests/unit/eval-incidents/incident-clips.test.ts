import { describe, expect, test } from "vitest";
import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import { CaptureMetricName } from "@/lib/enums/capture";
import { CaughtMistakeSignal } from "@/lib/enums/eval-incidents";
import {
  toIncidentClips,
  toIncidentWindow,
  toStoredIncidentWindow,
} from "@/lib/helpers/eval-incidents/incident-clips";
import type { MediaCoverageRow } from "@/lib/types/capture";
import type {
  IncidentClip,
  IncidentWindow,
} from "@/lib/types/eval-incidents";
import type { RecordingObservationSegment } from "@/lib/types/recording-observations";
import {
  at,
  codeChange,
  commit,
  coverage,
  turn,
} from "../capture-query/_capture-view-fixtures";
import {
  agentFailureEvidence,
  caughtMistakeEvidence,
  falseSuccessEvidence,
  largeChangeEvidence,
  recordingSegment,
  shippedIssueEvidence,
  storedIncident,
  testTamperingEvidence,
  toIncidentRecord,
} from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowInput = {
  incidentKey: string;
  start: number;
  end: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Ten one-minute screen segments, `seg-0` at 0 s to `seg-9` at 540 s. */
const SEGMENTS: RecordingObservationSegment[] = Array.from(
  { length: 10 },
  (_, index) => recordingSegment({ id: `seg-${index}`, start: index * 60 }),
);

const FULLY_COVERED: MediaCoverageRow[] = [
  coverage({ id: "cov-1", start: 0, end: 600 }),
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** An uncapped incident window between two fixture seconds. */
function incidentWindow({ incidentKey, start, end }: WindowInput): IncidentWindow {
  return { incidentKey, start: at(start), end: at(end), isCapped: false };
}

/** A clip's segment ids, in order. */
function segmentIds(clip: IncidentClip): string[] {
  return clip.clips.map((entry) => entry.segmentId);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toIncidentWindow", () => {
  test("a shipped issue watches from the anchor turn's end to the next prompt", async () => {
    const record = await toIncidentRecord({
      turns: [turn({ id: "turn-1", start: 0, end: 100 })],
    });
    const incident = storedIncident({
      key: "X1",
      start: 50,
      evidence: shippedIssueEvidence({
        turnKey: "E:turn-1",
        nextPromptAt: at(200).toISOString(),
      }),
    });

    expect(toIncidentWindow({ incident, record })).toEqual({
      incidentKey: "X1",
      start: at(100),
      end: at(200),
      isCapped: false,
    });
  });

  test("with no next prompt the window runs three minutes past its start", async () => {
    const record = await toIncidentRecord({});
    const incident = storedIncident({
      key: "X1",
      start: 50,
      evidence: testTamperingEvidence(),
    });

    expect(toIncidentWindow({ incident, record })).toMatchObject({
      start: at(50),
      end: at(230),
    });
  });

  test("a turn the record lacks falls back to the incident's start", async () => {
    const record = await toIncidentRecord({});
    const incident = storedIncident({
      key: "X1",
      start: 50,
      evidence: shippedIssueEvidence({ turnKey: "E:turn-gone" }),
    });

    expect(toIncidentWindow({ incident, record }).start).toEqual(at(50));
  });

  test("a large change stops at the first commit after it, when that comes before the next prompt", async () => {
    const record = await toIncidentRecord({
      turns: [turn({ id: "turn-1", start: 0, end: 100 })],
      commits: [commit({ sha: "a", at: 40 }), commit({ sha: "b", at: 150 })],
    });
    const incident = storedIncident({
      key: "X1",
      start: 60,
      evidence: largeChangeEvidence({
        turnKey: "E:turn-1",
        nextPromptAt: at(250).toISOString(),
      }),
    });

    expect(toIncidentWindow({ incident, record })).toMatchObject({
      start: at(100),
      end: at(150),
    });
  });

  test("the cap keeps the first five minutes of a review", async () => {
    const record = await toIncidentRecord({});
    const incident = storedIncident({
      key: "X1",
      start: 100,
      evidence: shippedIssueEvidence({ nextPromptAt: at(1_000).toISOString() }),
    });

    expect(toIncidentWindow({ incident, record })).toEqual({
      incidentKey: "X1",
      start: at(100),
      end: at(400),
      isCapped: true,
    });
  });

  test.each([
    ["agent failure", agentFailureEvidence],
    ["false success", falseSuccessEvidence],
  ])("the cap keeps the last five minutes of an %s, where the reaction is", async (_kind, toEvidence) => {
    const record = await toIncidentRecord({});
    const incident = storedIncident({
      key: "X1",
      start: 0,
      evidence: toEvidence({ nextPromptAt: at(1_000).toISOString() }),
    });

    expect(toIncidentWindow({ incident, record })).toEqual({
      incidentKey: "X1",
      start: at(700),
      end: at(1_000),
      isCapped: true,
    });
  });

  test("a rejected edit is watched from its proposal to just past the catch", async () => {
    const record = await toIncidentRecord({
      codeChanges: [
        codeChange({ id: "change-caught", proposedAt: 10, resolvedAt: 40 }),
      ],
    });
    const incident = storedIncident({
      key: "X1",
      start: 40,
      evidence: caughtMistakeEvidence(),
    });

    expect(toIncidentWindow({ incident, record })).toMatchObject({
      start: at(10),
      end: at(70),
    });
  });

  test("a reverted change is watched from its landing to just past the corrective change", async () => {
    const record = await toIncidentRecord({
      codeChanges: [
        codeChange({ id: "change-caught", proposedAt: 10, resolvedAt: 40 }),
        codeChange({ id: "change-fix", proposedAt: 90, resolvedAt: 100 }),
      ],
    });
    const incident = storedIncident({
      key: "X1",
      start: 40,
      evidence: caughtMistakeEvidence({
        signal: CaughtMistakeSignal.Reverted,
        correctiveChangeKey: "D:change-fix",
        deniedReason: null,
      }),
    });

    expect(toIncidentWindow({ incident, record })).toMatchObject({
      start: at(40),
      end: at(130),
    });
  });

  test("a next prompt before the start gives an empty window, never a backwards one", async () => {
    const record = await toIncidentRecord({});
    const incident = storedIncident({
      key: "X1",
      start: 100,
      evidence: testTamperingEvidence({ nextPromptAt: at(90).toISOString() }),
    });

    expect(toIncidentWindow({ incident, record })).toMatchObject({
      start: at(100),
      end: at(100),
    });
  });
});

describe("toIncidentClips", () => {
  test("a window inside one segment gets a one-segment clip numbered from 1", async () => {
    const record = await toIncidentRecord({ mediaCoverage: FULLY_COVERED });

    const { clips, unrecordedKeys } = toIncidentClips({
      windows: [incidentWindow({ incidentKey: "X1", start: 130, end: 170 })],
      segments: SEGMENTS,
      record,
    });

    expect(unrecordedKeys).toEqual([]);
    expect(clips).toHaveLength(1);
    expect(clips[0]).toMatchObject({
      key: "K1",
      ordinal: 1,
      startedAt: at(120),
      endedAt: at(180),
      incidentKeys: ["X1"],
    });
    expect(clips[0]?.clips[0]?.index).toBe(1);
  });

  test("windows sharing a segment share a clip", async () => {
    const record = await toIncidentRecord({ mediaCoverage: FULLY_COVERED });

    const { clips } = toIncidentClips({
      windows: [
        incidentWindow({ incidentKey: "X2", start: 150, end: 200 }),
        incidentWindow({ incidentKey: "X1", start: 100, end: 130 }),
      ],
      segments: SEGMENTS,
      record,
    });

    expect(clips).toHaveLength(1);
    expect(clips[0]?.incidentKeys).toEqual(["X1", "X2"]);
    expect(clips[0] && segmentIds(clips[0])).toEqual(["seg-1", "seg-2", "seg-3"]);
  });

  test("windows with no footage in common get their own clips, in time order", async () => {
    const record = await toIncidentRecord({ mediaCoverage: FULLY_COVERED });

    const { clips } = toIncidentClips({
      windows: [
        incidentWindow({ incidentKey: "X1", start: 400, end: 410 }),
        incidentWindow({ incidentKey: "X2", start: 10, end: 20 }),
      ],
      segments: SEGMENTS,
      record,
    });

    expect(
      clips.map((clip) => [clip.key, clip.incidentKeys, segmentIds(clip)]),
    ).toEqual([
      ["K1", ["X2"], ["seg-0"]],
      ["K2", ["X1"], ["seg-6"]],
    ]);
  });

  test("a merge past the segment cap opens a new clip, uploading the shared segment twice", async () => {
    const record = await toIncidentRecord({ mediaCoverage: FULLY_COVERED });

    const { clips } = toIncidentClips({
      windows: [
        incidentWindow({ incidentKey: "X1", start: 0, end: 300 }),
        incidentWindow({ incidentKey: "X2", start: 250, end: 420 }),
      ],
      segments: SEGMENTS,
      record,
    });

    expect(clips.map(segmentIds)).toEqual([
      ["seg-0", "seg-1", "seg-2", "seg-3", "seg-4"],
      ["seg-4", "seg-5", "seg-6"],
    ]);
  });

  test("an incident under half covered is unrecorded and joins no clip", async () => {
    const record = await toIncidentRecord({
      mediaCoverage: [
        coverage({ id: "cov-1", start: 0, end: 300 }),
        coverage({ id: "gap-1", start: 300, end: 600, covered: false }),
      ],
    });

    const { clips, unrecordedKeys } = toIncidentClips({
      windows: [incidentWindow({ incidentKey: "X1", start: 250, end: 500 })],
      segments: SEGMENTS,
      record,
    });

    expect(clips).toEqual([]);
    expect(unrecordedKeys).toEqual(["X1"]);
  });

  test("a covered stretch with no uploaded segment is unrecorded", async () => {
    const record = await toIncidentRecord({ mediaCoverage: FULLY_COVERED });

    const { unrecordedKeys } = toIncidentClips({
      windows: [incidentWindow({ incidentKey: "X1", start: 10, end: 20 })],
      segments: [],
      record,
    });

    expect(unrecordedKeys).toEqual(["X1"]);
  });

  test("a camera-only stretch counts as uncovered", async () => {
    const record = await toIncidentRecord({
      mediaCoverage: [
        coverage({
          id: "cam-1",
          start: 0,
          end: 600,
          stream: AssessmentRecordingStream.Camera,
        }),
      ],
    });

    const { unrecordedKeys } = toIncidentClips({
      windows: [incidentWindow({ incidentKey: "X1", start: 10, end: 20 })],
      segments: SEGMENTS,
      record,
    });

    expect(unrecordedKeys).toEqual(["X1"]);
  });

  test("the same windows in any order cut the same clips", async () => {
    const record = await toIncidentRecord({ mediaCoverage: FULLY_COVERED });
    const windows = [
      incidentWindow({ incidentKey: "X1", start: 10, end: 20 }),
      incidentWindow({ incidentKey: "X2", start: 10, end: 70 }),
      incidentWindow({ incidentKey: "X3", start: 400, end: 410 }),
    ];

    expect(
      toIncidentClips({ windows: windows.toReversed(), segments: SEGMENTS, record }),
    ).toEqual(toIncidentClips({ windows, segments: SEGMENTS, record }));
  });
});

describe("toStoredIncidentWindow", () => {
  const window = incidentWindow({ incidentKey: "X1", start: 100, end: 200 });
  const gap = coverage({ id: "gap-1", start: 150, end: 300, covered: false });

  test("stores the window's bounds and cap", () => {
    expect(
      toStoredIncidentWindow({
        window: { ...window, isCapped: true },
        mediaCoverage: [],
        metrics: {},
      }),
    ).toEqual({
      windowStart: at(100).toISOString(),
      windowEnd: at(200).toISOString(),
      windowCapped: true,
      inUnrecordedStretch: false,
    });
  });

  test("is in an unrecorded stretch when it overlaps a gap and work went unrecorded", () => {
    expect(
      toStoredIncidentWindow({
        window,
        mediaCoverage: [gap],
        metrics: { [CaptureMetricName.UnrecordedEditCount]: 2 },
      }).inUnrecordedStretch,
    ).toBe(true);
  });

  test("a gap with no unrecorded work isn't flagged", () => {
    expect(
      toStoredIncidentWindow({
        window,
        mediaCoverage: [gap],
        metrics: { [CaptureMetricName.UnrecordedPromptCount]: 0 },
      }).inUnrecordedStretch,
    ).toBe(false);
  });

  test("unrecorded work outside the window isn't flagged", () => {
    expect(
      toStoredIncidentWindow({
        window,
        mediaCoverage: [
          coverage({ id: "gap-2", start: 300, end: 400, covered: false }),
        ],
        metrics: { [CaptureMetricName.UnrecordedPromptCount]: 3 },
      }).inUnrecordedStretch,
    ).toBe(false);
  });
});
