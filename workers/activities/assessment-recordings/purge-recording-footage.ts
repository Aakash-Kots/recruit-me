import type { PurgedRecordingFootage } from "@/lib/types/assessment-recordings";
import { purgeAssessmentRecordingFootage } from "@/server/services/assessment-recordings/purge-assessment-recording-footage";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PurgeRecordingFootageActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Delete one assessment's expired recording footage, keeping its stamped coverage. */
export async function executePurgeRecordingFootageActivity({
  assessmentId,
}: PurgeRecordingFootageActivityInput): Promise<PurgedRecordingFootage> {
  try {
    return await purgeAssessmentRecordingFootage({
      assessmentId,
      now: new Date(),
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
