import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { describeRecordingCoverage } from "@/lib/helpers/assessment-recordings/describe-recording-coverage";
import { isRecordingUploadWindowOpen } from "@/lib/helpers/assessment-recordings/is-recording-upload-window-open";
import { listRecordingGaps } from "@/lib/helpers/assessment-recordings/list-recording-gaps";
import type {
  ReadWorkSessionRecordingInput,
  WorkSessionRecordingReading,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Once retention deletes the footage, the gaps stamped at finalize stand in for
// the ones the segments would have shown.
/** Explain a work-session recording's gaps and read its coverage for the answer card. */
export function readWorkSessionRecording({
  status,
  startedAt,
  submittedAt,
  recording,
  now,
}: ReadWorkSessionRecordingInput): WorkSessionRecordingReading {
  const isUploadWindowOpen = isRecordingUploadWindowOpen({
    kind: AssessmentRecordingKind.WorkSession,
    assessmentStatus: status,
    submittedAt,
    now,
  });
  const gaps =
    recording === null
      ? []
      : (recording.stamp?.gaps ??
        listRecordingGaps({
          gaps: recording.coverage.gaps,
          takes: recording.takes,
          clockWindow: recording.clockWindow,
          isUploadWindowOpen,
        }));

  return {
    gaps,
    reading: describeRecordingCoverage({
      status,
      startedAt,
      playback: recording,
      gaps,
      isUploadWindowOpen,
    }),
  };
}
