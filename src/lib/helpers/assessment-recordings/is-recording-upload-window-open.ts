import { ASSESSMENT_RECORDING_UPLOAD_GRACE_MS } from "@/lib/constants/assessment-recordings";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type { IsRecordingUploadWindowOpenInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Completed counts as well as submitted: a company can complete an assessment
// minutes after it is collected, before the last buffered segments have landed.
/** Whether a take of one kind may still upload recording segments at `now`. */
export function isRecordingUploadWindowOpen(
  input: IsRecordingUploadWindowOpenInput,
): boolean {
  const { now } = input;
  switch (input.kind) {
    case AssessmentRecordingKind.WorkSession: {
      const { assessmentStatus, submittedAt } = input;
      if (assessmentStatus === AssessmentStatus.InProgress) return true;
      if (
        submittedAt === null ||
        (assessmentStatus !== AssessmentStatus.Submitted &&
          assessmentStatus !== AssessmentStatus.Completed)
      ) {
        return false;
      }
      return now.getTime() <= submittedAt.getTime() + ASSESSMENT_RECORDING_UPLOAD_GRACE_MS;
    }
    case AssessmentRecordingKind.FollowUp: {
      const { followUpStatus, closedAt } = input;
      if (
        followUpStatus === AssessmentFollowUpStatus.Pending ||
        followUpStatus === AssessmentFollowUpStatus.InProgress
      ) {
        return true;
      }
      if (followUpStatus === null || closedAt === null) return false;
      return now.getTime() <= closedAt.getTime() + ASSESSMENT_RECORDING_UPLOAD_GRACE_MS;
    }
  }
}
