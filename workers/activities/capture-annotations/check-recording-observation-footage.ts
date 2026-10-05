import type { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import { checkRecordingObservationFootage } from "@/server/services/capture-annotations/check-recording-observation-footage";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CheckRecordingObservationFootageActivityInput = {
  sessionRecordId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Why a session record's screen recording can't be observed, or null when it can. */
export async function executeCheckRecordingObservationFootageActivity(
  input: CheckRecordingObservationFootageActivityInput,
): Promise<AssessmentEvalSettleReason | null> {
  try {
    return await checkRecordingObservationFootage(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
