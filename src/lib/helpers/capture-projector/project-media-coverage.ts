import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import {
  CAPTURE_MEDIA_COVERAGE_NAMESPACE,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import { listRecordingGaps } from "@/lib/helpers/assessment-recordings/list-recording-gaps";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import type {
  RecordingGapView,
  RecordingPlaybackTake,
  RecordingSpan,
} from "@/lib/types/assessment-recordings";
import type {
  MediaCoverageRow,
  ProjectedRecording,
  ProjectedRecordingSegment,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectMediaCoverageInput = {
  scopeId: string;
  recording: ProjectedRecording;
};

// A coverage row before its id is derived.
type CoverageStretch = Omit<
  MediaCoverageRow,
  "id" | "scopeId" | "projectorVersion"
>;

type ProjectSegmentGroupInput = {
  segments: readonly ProjectedRecordingSegment[];
  takes: readonly RecordingPlaybackTake[];
  /** Whether the stamp's gaps stand in for this group's own. */
  isStamped: boolean;
};

type ToStampedGapInput = {
  gap: RecordingGapView;
  takes: readonly RecordingPlaybackTake[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function mergeSegments(
  segments: readonly ProjectedRecordingSegment[],
): RecordingSpan[] {
  return segments
    .toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    )
    .reduce<RecordingSpan[]>((runs, { startedAt, endedAt }) => {
      const last = runs.at(-1);
      if (
        last &&
        startedAt.getTime() - last.endedAt.getTime() <=
          ASSESSMENT_RECORDING_GAP_TOLERANCE_MS
      ) {
        return [
          ...runs.slice(0, -1),
          {
            startedAt: last.startedAt,
            endedAt: endedAt > last.endedAt ? endedAt : last.endedAt,
          },
        ];
      }
      return [...runs, { startedAt, endedAt }];
    }, []);
}

// Only the holes between covered runs are known before the stamp; the edges
// depend on a clock window that is still open.
function projectSegmentGroup({
  segments,
  takes,
  isStamped,
}: ProjectSegmentGroupInput): CoverageStretch[] {
  const first = segments[0];
  if (!first) return [];
  const { recordingId, stream } = first;
  const runs = mergeSegments(segments);
  const covered = runs.map(
    (run): CoverageStretch => ({
      recordingId,
      stream,
      covered: true,
      gapReason: null,
      ...run,
    }),
  );
  const firstRun = runs[0];
  const lastRun = runs.at(-1);
  if (isStamped || !firstRun || !lastRun) return covered;

  // The clock window only matters to a still-open upload window, never assumed here.
  const gaps = listRecordingGaps({
    gaps: runs.slice(1).map((run, index) => ({
      startedAt: runs[index]?.endedAt ?? run.startedAt,
      endedAt: run.startedAt,
    })),
    takes,
    clockWindow: { startedAt: firstRun.startedAt, endedAt: lastRun.endedAt },
    isUploadWindowOpen: false,
  });
  return [
    ...covered,
    ...gaps.map(
      ({ startedAt, endedAt, reason }): CoverageStretch => ({
        recordingId,
        stream,
        covered: false,
        gapReason: reason,
        startedAt,
        endedAt,
      }),
    ),
  ];
}

// A stamped gap belongs to the take running when it opened, as its reason was
// judged; one before every take goes to the first.
function toStampedGap({ gap, takes }: ToStampedGapInput): CoverageStretch[] {
  const take =
    takes.findLast(
      ({ startedAt }) =>
        startedAt.getTime() <=
        gap.startedAt.getTime() + ASSESSMENT_RECORDING_GAP_TOLERANCE_MS,
    ) ?? takes[0];
  if (!take) return [];
  return [
    {
      recordingId: take.id,
      stream: AssessmentRecordingStream.Screen,
      covered: false,
      gapReason: gap.reason,
      startedAt: gap.startedAt,
      endedAt: gap.endedAt,
    },
  ];
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Finalize stamps the screen stream's gaps once the upload window closes; those
// replace the screen's interior gaps, while the camera's are always read off its segments.
/** The covered stretches and gaps of every take and stream of the scope's recording. */
export function projectMediaCoverage({
  scopeId,
  recording,
}: ProjectMediaCoverageInput): Promise<MediaCoverageRow[]> {
  const { takes, segments, stampedGaps } = recording;
  const groups = Map.groupBy(
    segments,
    ({ recordingId, stream }) => `${recordingId}|${stream}`,
  );
  const stretches = [
    ...[...groups.values()].flatMap((group) =>
      projectSegmentGroup({
        segments: group,
        takes,
        isStamped:
          stampedGaps !== null &&
          group[0]?.stream === AssessmentRecordingStream.Screen,
      }),
    ),
    ...(stampedGaps ?? []).flatMap((gap) => toStampedGap({ gap, takes })),
  ];
  return Promise.all(
    stretches.map(
      async (stretch): Promise<MediaCoverageRow> => ({
        id: await toCaptureRowId({
          namespace: CAPTURE_MEDIA_COVERAGE_NAMESPACE,
          parts: [
            stretch.recordingId,
            stretch.stream,
            String(stretch.covered),
            stretch.startedAt.toISOString(),
          ],
        }),
        scopeId,
        projectorVersion: CAPTURE_PROJECTOR_VERSION,
        ...stretch,
      }),
    ),
  );
}
