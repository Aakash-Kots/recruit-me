import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import { RECORDING_OBSERVATION_WINDOW_SEGMENTS } from "@/lib/constants/recording-observations";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import type { MediaCoverageRow } from "@/lib/types/capture";
import type {
  ObservableRecordingSegment,
  RecordingObservationSegment,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CoveredScreenSegmentsInput = {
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

// A segment belongs to the covered row of its own take that its start falls in, so
// a stretch the record reports as a gap never reaches a model.
/** Uploaded screen segments grouped by the covered screen row each starts in, in time order. */
function toCoveredRowSegments({
  mediaCoverage,
  segments,
}: CoveredScreenSegmentsInput): RecordingObservationSegment[][] {
  const screenSegments = segments
    .filter(
      (segment) =>
        segment.stream === AssessmentRecordingStream.Screen &&
        segment.status === AssessmentRecordingSegmentStatus.Uploaded,
    )
    .toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    );

  return mediaCoverage
    .filter(
      (row) => row.covered && row.stream === AssessmentRecordingStream.Screen,
    )
    .toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    )
    .map((row) =>
      screenSegments.filter(
        (segment) =>
          segment.recordingId === row.recordingId &&
          segment.startedAt.getTime() >= row.startedAt.getTime() &&
          segment.startedAt.getTime() < row.endedAt.getTime(),
      ),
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

/** The uploaded screen segments inside a record's covered screen rows, in time order. */
export function listCoveredScreenSegments(
  input: CoveredScreenSegmentsInput,
): RecordingObservationSegment[] {
  return toCoveredRowSegments(input).flat();
}

/** A window's clips as the stored segments `withUploadedWindowClips` uploads. */
export function toWindowSegments(
  window: RecordingObservationWindow,
): ObservableRecordingSegment[] {
  return window.clips.map((clip) => ({
    id: clip.segmentId,
    stream: AssessmentRecordingStream.Screen,
    status: AssessmentRecordingSegmentStatus.Uploaded,
    storageKey: clip.storageKey,
    mimeType: clip.mimeType,
    startedAt: clip.startedAt,
    endedAt: clip.endedAt,
  }));
}


// Cut inside the record's covered screen rows, so a window never spans a gap the
// record already reports, and the same record always cuts the same `W<n>` keys.
/** A record's covered screen footage cut into windows of up to five consecutive clips. */
export function buildObservationWindows(
  input: CoveredScreenSegmentsInput,
): RecordingObservationWindow[] {
  const runs = toCoveredRowSegments(input).flatMap(toSegmentRuns);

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
