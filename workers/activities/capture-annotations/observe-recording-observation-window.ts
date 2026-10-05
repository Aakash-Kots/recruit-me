import type { WindowObservationResult } from "@/lib/types/recording-observations";
import { observeRecordingObservationWindow } from "@/server/services/capture-annotations/observe-recording-observation-window";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObserveRecordingObservationWindowActivityInput = {
  sessionRecordId: string;
  windowKey: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Observe one window of a session record's screen recording. */
export async function executeObserveRecordingObservationWindowActivity(
  input: ObserveRecordingObservationWindowActivityInput,
): Promise<WindowObservationResult> {
  try {
    return await observeRecordingObservationWindow(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
