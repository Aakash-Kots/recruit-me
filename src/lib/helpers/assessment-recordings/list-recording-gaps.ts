import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingEndReason,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import type {
  ListRecordingGapsInput,
  RecordingGapView,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A take that ended cleanly, or was closed by the upload window, and still left
// a hole lost segments on the way up.
const END_REASON_GAP_REASONS: Record<
  AssessmentRecordingEndReason,
  RecordingGapReason
> = {
  [AssessmentRecordingEndReason.ShareStopped]: RecordingGapReason.ShareStopped,
  [AssessmentRecordingEndReason.DeviceLost]: RecordingGapReason.DeviceLost,
  [AssessmentRecordingEndReason.PageClosed]: RecordingGapReason.PageClosed,
  [AssessmentRecordingEndReason.Completed]: RecordingGapReason.NotUploaded,
  [AssessmentRecordingEndReason.UploadWindowClosed]: RecordingGapReason.NotUploaded,
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A gap is explained by the take that was running when it opened: if that take
// ended before the gap closed, its end reason says why; if it ran on past the
// gap, its segments never landed. The take's end is judged against the gap's
// close rather than its open, since the server stamps the end a moment after
// the last segment stops.
/** Each gap in a recording with the reason a reviewer is shown for it. */
export function listRecordingGaps({
  gaps,
  takes,
  clockWindow,
  isUploadWindowOpen,
}: ListRecordingGapsInput): RecordingGapView[] {
  const windowEndMs = clockWindow.endedAt.getTime();

  return gaps.map((gap) => {
    const gapStartMs = gap.startedAt.getTime();
    const gapEndMs = gap.endedAt.getTime();
    const take = takes.findLast(
      (entry) =>
        entry.startedAt.getTime() <=
        gapStartMs + ASSESSMENT_RECORDING_GAP_TOLERANCE_MS,
    );
    const endReason =
      take?.endedAt !== null &&
      take?.endedAt !== undefined &&
      take.endedAt.getTime() <= gapEndMs
        ? take.endReason
        : null;

    const reason =
      take === undefined
        ? RecordingGapReason.BeforeFirstTake
        : isUploadWindowOpen && gapEndMs >= windowEndMs
          ? RecordingGapReason.StillUploading
          : endReason === null
            ? RecordingGapReason.NotUploaded
            : END_REASON_GAP_REASONS[endReason];

    return {
      startedAt: gap.startedAt,
      endedAt: gap.endedAt,
      durationMs: gapEndMs - gapStartMs,
      reason,
    };
  });
}
