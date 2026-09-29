import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import { RECORDING_OBSERVATION_WINDOW_SEGMENTS } from "@/lib/constants/recording-observations";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import type {
  RecordingObservationSegment,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRecordingObservationWindowsInput = {
  segments: readonly RecordingObservationSegment[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether a segment has to open a new window rather than join the one before it. */
function startsNewWindow(
  segment: RecordingObservationSegment,
  run: readonly RecordingObservationSegment[],
): boolean {
  const last = run.at(-1);
  if (last === undefined) return true;
  return (
    run.length >= RECORDING_OBSERVATION_WINDOW_SEGMENTS ||
    segment.recordingId !== last.recordingId ||
    segment.startedAt.getTime() - last.endedAt.getTime() >
      ASSESSMENT_RECORDING_GAP_TOLERANCE_MS
  );
}

// A window never spans a take boundary or a gap, so the model is never shown two
// stretches of footage as if they were continuous; a short tail window is fine.
/** Cut a recording's uploaded screen segments into windows of consecutive clips. */
export function buildRecordingObservationWindows({
  segments,
}: BuildRecordingObservationWindowsInput): RecordingObservationWindow[] {
  const runs = segments
    .filter(
      (segment) =>
        segment.stream === AssessmentRecordingStream.Screen &&
        segment.status === AssessmentRecordingSegmentStatus.Uploaded,
    )
    .toSorted((left, right) => left.startedAt.getTime() - right.startedAt.getTime())
    .reduce<RecordingObservationSegment[][]>((windows, segment) => {
      const run = windows.at(-1) ?? [];
      return startsNewWindow(segment, run)
        ? [...windows, [segment]]
        : [...windows.slice(0, -1), [...run, segment]];
    }, []);

  return runs.flatMap((run, index) => {
    const first = run[0];
    const last = run.at(-1);
    if (first === undefined || last === undefined) return [];
    return [
      {
        key: first.id,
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
