import type { SweptOrphanedRecordingFootage } from "@/lib/types/assessment-recordings";
import { sweepOrphanedRecordingFootage } from "@/server/services/assessment-recordings/sweep-orphaned-recording-footage";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Delete recording footage left behind by deleted assessments and workspaces. */
export async function executeSweepOrphanedRecordingsActivity(): Promise<SweptOrphanedRecordingFootage> {
  try {
    return await sweepOrphanedRecordingFootage();
  } catch (error) {
    throw toInngestError(error);
  }
}
