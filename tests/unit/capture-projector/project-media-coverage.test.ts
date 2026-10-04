import { describe, expect, test } from "vitest";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import { projectMediaCoverage } from "@/lib/helpers/capture-projector/project-media-coverage";
import type { RecordingPlaybackTake } from "@/lib/types/assessment-recordings";
import type {
  MediaCoverageRow,
  ProjectedRecording,
  ProjectedRecordingSegment,
} from "@/lib/types/capture";
import { atOffset, TEST_SCOPE_ID } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SegmentInput = {
  recordingId: string;
  fromSeconds: number;
  toSeconds: number;
  stream?: AssessmentRecordingStream;
};

type GapInput = SegmentInput & {
  gapReason: RecordingGapReason;
};

// A row without its derived fields, so assertions read as the stretch itself.
type CoverageStretch = Pick<
  MediaCoverageRow,
  "recordingId" | "stream" | "covered" | "gapReason" | "startedAt" | "endedAt"
>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FIRST_TAKE: RecordingPlaybackTake = {
  id: "take-1",
  status: AssessmentRecordingStatus.Ended,
  startedAt: atOffset(0),
  endedAt: atOffset(100_000),
  endReason: AssessmentRecordingEndReason.ShareStopped,
};

const SECOND_TAKE: RecordingPlaybackTake = {
  id: "take-2",
  status: AssessmentRecordingStatus.Recording,
  startedAt: atOffset(150_000),
  endedAt: null,
  endReason: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function segment({
  recordingId,
  fromSeconds,
  toSeconds,
  stream = AssessmentRecordingStream.Screen,
}: SegmentInput): ProjectedRecordingSegment {
  return {
    recordingId,
    stream,
    startedAt: atOffset(fromSeconds * 1_000),
    endedAt: atOffset(toSeconds * 1_000),
  };
}

async function projectStretches(
  recording: ProjectedRecording,
): Promise<CoverageStretch[]> {
  const rows = await projectMediaCoverage({
    scopeId: TEST_SCOPE_ID,
    recording,
  });
  return rows
    .map(({ recordingId, stream, covered, gapReason, startedAt, endedAt }) => ({
      recordingId,
      stream,
      covered,
      gapReason,
      startedAt,
      endedAt,
    }))
    .toSorted(
      (left, right) =>
        left.stream.localeCompare(right.stream) ||
        left.startedAt.getTime() - right.startedAt.getTime(),
    );
}

function covered(input: SegmentInput): CoverageStretch {
  return { ...segment(input), covered: true, gapReason: null };
}

function gap({ gapReason, ...input }: GapInput): CoverageStretch {
  return { ...segment(input), covered: false, gapReason };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectMediaCoverage", () => {
  test("segments within the tolerance merge, and a wider hole is an interior gap", async () => {
    const stretches = await projectStretches({
      takes: [SECOND_TAKE],
      segments: [
        segment({ recordingId: "take-2", fromSeconds: 150, toSeconds: 210 }),
        segment({ recordingId: "take-2", fromSeconds: 212, toSeconds: 270 }),
        segment({ recordingId: "take-2", fromSeconds: 280, toSeconds: 330 }),
      ],
      stampedGaps: null,
    });
    expect(stretches).toEqual([
      covered({ recordingId: "take-2", fromSeconds: 150, toSeconds: 270 }),
      gap({
        recordingId: "take-2",
        fromSeconds: 270,
        toSeconds: 280,
        gapReason: RecordingGapReason.NotUploaded,
      }),
      covered({ recordingId: "take-2", fromSeconds: 280, toSeconds: 330 }),
    ]);
  });

  test("before the stamp, only holes inside a take are gaps, per stream", async () => {
    const stretches = await projectStretches({
      takes: [FIRST_TAKE, SECOND_TAKE],
      segments: [
        segment({ recordingId: "take-1", fromSeconds: 0, toSeconds: 100 }),
        segment({ recordingId: "take-2", fromSeconds: 150, toSeconds: 200 }),
        segment({
          recordingId: "take-1",
          fromSeconds: 0,
          toSeconds: 40,
          stream: AssessmentRecordingStream.Camera,
        }),
        segment({
          recordingId: "take-1",
          fromSeconds: 60,
          toSeconds: 100,
          stream: AssessmentRecordingStream.Camera,
        }),
      ],
      stampedGaps: null,
    });
    expect(stretches).toEqual([
      covered({
        recordingId: "take-1",
        fromSeconds: 0,
        toSeconds: 40,
        stream: AssessmentRecordingStream.Camera,
      }),
      gap({
        recordingId: "take-1",
        fromSeconds: 40,
        toSeconds: 60,
        gapReason: RecordingGapReason.NotUploaded,
        stream: AssessmentRecordingStream.Camera,
      }),
      covered({
        recordingId: "take-1",
        fromSeconds: 60,
        toSeconds: 100,
        stream: AssessmentRecordingStream.Camera,
      }),
      covered({ recordingId: "take-1", fromSeconds: 0, toSeconds: 100 }),
      covered({ recordingId: "take-2", fromSeconds: 150, toSeconds: 200 }),
    ]);
  });

  test("once stamped, the screen's gaps and reasons are the stamp's", async () => {
    const stretches = await projectStretches({
      takes: [FIRST_TAKE, SECOND_TAKE],
      segments: [
        segment({ recordingId: "take-1", fromSeconds: 10, toSeconds: 100 }),
        segment({ recordingId: "take-2", fromSeconds: 150, toSeconds: 200 }),
        segment({ recordingId: "take-2", fromSeconds: 220, toSeconds: 260 }),
        segment({
          recordingId: "take-2",
          fromSeconds: 150,
          toSeconds: 180,
          stream: AssessmentRecordingStream.Camera,
        }),
        segment({
          recordingId: "take-2",
          fromSeconds: 190,
          toSeconds: 260,
          stream: AssessmentRecordingStream.Camera,
        }),
      ],
      stampedGaps: [
        {
          startedAt: atOffset(-5_000),
          endedAt: atOffset(10_000),
          durationMs: 15_000,
          reason: RecordingGapReason.BeforeFirstTake,
        },
        {
          startedAt: atOffset(100_000),
          endedAt: atOffset(150_000),
          durationMs: 50_000,
          reason: RecordingGapReason.ShareStopped,
        },
        {
          startedAt: atOffset(200_000),
          endedAt: atOffset(220_000),
          durationMs: 20_000,
          reason: RecordingGapReason.NotUploaded,
        },
      ],
    });
    expect(stretches).toEqual([
      covered({
        recordingId: "take-2",
        fromSeconds: 150,
        toSeconds: 180,
        stream: AssessmentRecordingStream.Camera,
      }),
      gap({
        recordingId: "take-2",
        fromSeconds: 180,
        toSeconds: 190,
        gapReason: RecordingGapReason.NotUploaded,
        stream: AssessmentRecordingStream.Camera,
      }),
      covered({
        recordingId: "take-2",
        fromSeconds: 190,
        toSeconds: 260,
        stream: AssessmentRecordingStream.Camera,
      }),
      gap({
        recordingId: "take-1",
        fromSeconds: -5,
        toSeconds: 10,
        gapReason: RecordingGapReason.BeforeFirstTake,
      }),
      covered({ recordingId: "take-1", fromSeconds: 10, toSeconds: 100 }),
      gap({
        recordingId: "take-1",
        fromSeconds: 100,
        toSeconds: 150,
        gapReason: RecordingGapReason.ShareStopped,
      }),
      covered({ recordingId: "take-2", fromSeconds: 150, toSeconds: 200 }),
      gap({
        recordingId: "take-2",
        fromSeconds: 200,
        toSeconds: 220,
        gapReason: RecordingGapReason.NotUploaded,
      }),
      covered({ recordingId: "take-2", fromSeconds: 220, toSeconds: 260 }),
    ]);
  });

  test("ids are stable across runs and distinct per stretch", async () => {
    const recording: ProjectedRecording = {
      takes: [SECOND_TAKE],
      segments: [
        segment({ recordingId: "take-2", fromSeconds: 150, toSeconds: 200 }),
        segment({ recordingId: "take-2", fromSeconds: 220, toSeconds: 260 }),
      ],
      stampedGaps: null,
    };
    const first = await projectMediaCoverage({
      scopeId: TEST_SCOPE_ID,
      recording,
    });
    const again = await projectMediaCoverage({
      scopeId: TEST_SCOPE_ID,
      recording,
    });
    expect(again.map(({ id }) => id)).toEqual(first.map(({ id }) => id));
    expect(new Set(first.map(({ id }) => id)).size).toBe(3);
  });
});
