import type { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import { recordWindowObservation } from "@/server/services/recording-observations/record-window-observation";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordWindowObservationActivityInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  windowKey: string;
  /** ISO watermark the windows were listed under. */
  recordedBefore: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Observe and store one recording window for a run attempt, and say how it went. */
export async function executeRecordWindowObservationActivity({
  recordedBefore,
  ...input
}: RecordWindowObservationActivityInput): Promise<RecordingObservationWindowOutcome> {
  try {
    return await recordWindowObservation({
      ...input,
      recordedBefore: new Date(recordedBefore),
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
