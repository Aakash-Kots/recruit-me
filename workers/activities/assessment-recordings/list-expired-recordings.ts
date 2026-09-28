import { subDays } from "date-fns";
import { ASSESSMENT_RECORDING_RETENTION_BATCH_SIZE } from "@/lib/constants/assessment-recordings";
import { env } from "@/env";
import { listExpiredRecordingAssessments } from "@/server/services/assessment-recordings/list-expired-recording-assessments";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// One batch per run keeps the fan-out bounded; a backlog drains a night at a time.
/** The ids of assessments whose recording footage is past the retention period. */
export async function executeListExpiredRecordingsActivity(): Promise<string[]> {
  try {
    return await listExpiredRecordingAssessments({
      cutoff: subDays(new Date(), env.ASSESSMENT_RECORDING_RETENTION_DAYS),
      limit: ASSESSMENT_RECORDING_RETENTION_BATCH_SIZE,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
