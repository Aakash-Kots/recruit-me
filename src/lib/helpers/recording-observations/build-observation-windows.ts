import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import { RECORDING_OBSERVATION_WINDOW_SEGMENTS } from "@/lib/constants/recording-observations";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import type { MediaCoverageRow } from "@/lib/types/capture";
import type {
  RecordingObservationSegment,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildObservationWindowsInput = {
  mediaCoverage: readonly MediaCoverageRow[];
  segments: readonly RecordingObservationSegment[];
};

type StartsNewWindowInput = {
  segment: RecordingObservationSegment;
  run: readonly RecordingObservationSegment[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether a segment has to open a new window rather than join the one before it. */
function startsNewWindow({ segment, run }: StartsNewWindowInput): boolean {
  const last = run.at(-1);
  if (last === undefined) return true;
  return (
    run.length >= RECORDING_OBSERVATION_WINDOW_SEGMENTS ||
    segment.recordingId !== last.recordingId ||
    segment.startedAt.getTime() - last.endedAt.getTime() >
      ASSESSMENT_RECORDING_GAP_TOLERANCE_MS
  );
}

/** One covered stretch's segments cut into runs of consecutive clips. */
function toSegmentRuns(
  segments: readonly RecordingObservationSegment[],
): RecordingObservationSegment[][] {
  return segments.reduce<RecordingObservationSegment[][]>((runs, segment) => {
    const run = runs.at(-1) ?? [];
    return startsNewWindow({ segment, run })
      ? [...runs, [segment]]
      : [...runs.slice(0, -1), [...run, segment]];
  }, []);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Cut inside the record's covered screen rows, so a window never spans a gap the
// record already reports, and the same record always cuts the same `W<n>` keys.
/** A record's covered screen footage cut into windows of up to five consecutive clips. */
export function buildObservationWindows({
  mediaCoverage,
  segments,
}: BuildObservationWindowsInput): RecordingObservationWindow[] {
  const screenSegments = segments
    .filter(
      (segment) =>
        segment.stream === AssessmentRecordingStream.Screen &&
        segment.status === AssessmentRecordingSegmentStatus.Uploaded,
    )
    .toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    );

  const runs = mediaCoverage
    .filter(
      (row) => row.covered && row.stream === AssessmentRecordingStream.Screen,
    )
    .toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    )
    .flatMap((row) =>
      toSegmentRuns(
        screenSegments.filter(
          (segment) =>
            segment.recordingId === row.recordingId &&
            segment.startedAt.getTime() >= row.startedAt.getTime() &&
            segment.startedAt.getTime() < row.endedAt.getTime(),
        ),
      ),
    );

  return runs.flatMap((run, index) => {
    const first = run[0];
    const last = run.at(-1);
    if (first === undefined || last === undefined) return [];
    return [
      {
        key: `W${index + 1}`,
        ordinal: index + 1,
        startedAt: first.startedAt,
        endedAt: last.endedAt,
        clips: run.map((segment, clipIndex) => ({
          index: clipIndex + 1,
          segmentId: segment.id,
          storageKey: segment.storageKey,
          mimeType: segment.mimeType,
          startedAt: segment.startedAt,
          endedAt: segment.endedAt,
        })),
      },
    ];
  });
}
