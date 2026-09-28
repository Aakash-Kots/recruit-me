import { captureFollowUpFinalDiff } from "@/server/services/assessment-follow-ups/capture-follow-up-final-diff";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureFollowUpFinalDiffActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Save the follow-up box's edits to storage, returning the key or null when there was no box. */
export async function executeCaptureFollowUpFinalDiffActivity({
  assessmentId,
}: CaptureFollowUpFinalDiffActivityInput): Promise<string | null> {
  try {
    return await captureFollowUpFinalDiff({ assessmentId });
  } catch (error) {
    throw toInngestError(error);
  }
}
