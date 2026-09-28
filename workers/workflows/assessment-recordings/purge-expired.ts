import {
  ASSESSMENT_RECORDING_RETENTION_CRON,
  ASSESSMENT_RECORDING_RETENTION_RETRIES,
} from "@/lib/constants/assessment-recordings";
import { executeListExpiredRecordingsActivity } from "../../activities/assessment-recordings/list-expired-recordings";
import { executePurgeRecordingFootageActivity } from "../../activities/assessment-recordings/purge-recording-footage";
import { executeSweepOrphanedRecordingsActivity } from "../../activities/assessment-recordings/sweep-orphaned-recordings";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// One step per assessment, keyed by its id, so a retry replays only the purges
// that had not finished. Workspace deletion has no event to hang off, so the
// footage it strands is swept on the same clock.
/** Delete recording footage past retention, and footage whose assessment is gone. */
export const purgeExpiredRecordingsFunction = inngest.createFunction(
  {
    id: "assessment-recordings-purge-expired-recordings",
    retries: ASSESSMENT_RECORDING_RETENTION_RETRIES,
  },
  { cron: ASSESSMENT_RECORDING_RETENTION_CRON },
  async ({ step }) => {
    const expiredIds = await step.run("list-expired", () =>
      executeListExpiredRecordingsActivity(),
    );

    for (const assessmentId of expiredIds) {
      await step.run(`purge-${assessmentId}`, () =>
        executePurgeRecordingFootageActivity({ assessmentId }),
      );
    }

    await step.run("sweep-orphans", () =>
      executeSweepOrphanedRecordingsActivity(),
    );
  },
);
