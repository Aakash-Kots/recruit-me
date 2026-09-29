import type { RecordingEvalStamp } from "@/lib/types/assessment-evals";
import { readRecordingEvalStamp } from "@/server/services/assessment-evals/read-recording-eval-stamp";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadRecordingEvalStampActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Read whether an assessment's work-session recording is finalized, and whether its footage can be judged. */
export async function executeReadRecordingEvalStampActivity({
  assessmentId,
}: ReadRecordingEvalStampActivityInput): Promise<RecordingEvalStamp> {
  try {
    return await readRecordingEvalStamp({ assessmentId });
  } catch (error) {
    throw toInngestError(error);
  }
}
