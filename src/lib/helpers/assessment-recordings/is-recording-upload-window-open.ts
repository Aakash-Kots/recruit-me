import { ASSESSMENT_RECORDING_UPLOAD_GRACE_MS } from "@/lib/constants/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type { IsRecordingUploadWindowOpenInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Completed counts as well as submitted: a company can complete an assessment
// minutes after it is collected, before the last buffered segments have landed.
/** Whether an assessment may still upload recording segments at `now`. */
export function isRecordingUploadWindowOpen({
  assessmentStatus,
  submittedAt,
  now,
}: IsRecordingUploadWindowOpenInput): boolean {
  if (assessmentStatus === AssessmentStatus.InProgress) return true;
  if (
    submittedAt === null ||
    (assessmentStatus !== AssessmentStatus.Submitted &&
      assessmentStatus !== AssessmentStatus.Completed)
  ) {
    return false;
  }
  return (
    now.getTime() <= submittedAt.getTime() + ASSESSMENT_RECORDING_UPLOAD_GRACE_MS
  );
}
