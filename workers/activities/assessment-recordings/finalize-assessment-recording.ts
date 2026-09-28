import type { FinalizedAssessmentRecording } from "@/lib/types/assessment-recordings";
import { finalizeAssessmentRecording } from "@/server/services/assessment-recordings/finalize-assessment-recording";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FinalizeAssessmentRecordingActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The clock is read inside the step, so a retry judges the upload window afresh.
/** Close an assessment's recording once its upload window has closed, returning counts. */
export async function executeFinalizeAssessmentRecordingActivity({
  assessmentId,
}: FinalizeAssessmentRecordingActivityInput): Promise<FinalizedAssessmentRecording> {
  try {
    return await finalizeAssessmentRecording({ assessmentId, now: new Date() });
  } catch (error) {
    throw toInngestError(error);
  }
}
