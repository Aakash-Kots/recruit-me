import type { RecordingObservationWindowList } from "@/lib/types/recording-observations";
import { listRecordingObservationWindows } from "@/server/services/recording-observations/list-recording-observation-windows";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListRecordingObservationWindowsActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The clock is read inside the step, so a replay returns the watermark it memoized.
/** List the recording windows a run observes, under a watermark every later step reads with. */
export async function executeListRecordingObservationWindowsActivity({
  assessmentId,
}: ListRecordingObservationWindowsActivityInput): Promise<RecordingObservationWindowList> {
  try {
    return await listRecordingObservationWindows({ assessmentId, now: new Date() });
  } catch (error) {
    throw toInngestError(error);
  }
}
