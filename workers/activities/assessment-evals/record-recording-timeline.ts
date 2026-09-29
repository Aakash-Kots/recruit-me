import { recordRecordingTimeline } from "@/server/services/recording-observations/record-recording-timeline";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordRecordingTimelineActivityInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Roll a run attempt's observed windows up into a stored phase timeline. */
export async function executeRecordRecordingTimelineActivity(
  input: RecordRecordingTimelineActivityInput,
): Promise<void> {
  try {
    await recordRecordingTimeline(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
