import {
  AssessmentRecordingEndReason,
  RecorderStatus,
} from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type { ResolveRecordingResumeReasonInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An idle recorder on a running attempt means this page mounted after the take
// was lost to a reload or a closed tab, which reads as the page closing.
/** Why a running recorded attempt must resume its recording, or null when it need not. */
export function resolveRecordingResumeReason({
  assessmentStatus,
  isRecordingRequired,
  recorderStatus,
  lastEndReason,
}: ResolveRecordingResumeReasonInput): AssessmentRecordingEndReason | null {
  if (!isRecordingRequired || assessmentStatus !== AssessmentStatus.InProgress) {
    return null;
  }
  switch (recorderStatus) {
    case RecorderStatus.Recording:
    case RecorderStatus.Stopping:
    case RecorderStatus.Finished:
      return null;
    case RecorderStatus.Idle:
      return AssessmentRecordingEndReason.PageClosed;
    case RecorderStatus.Interrupted:
    case RecorderStatus.Failed:
      return lastEndReason ?? AssessmentRecordingEndReason.PageClosed;
  }
}
