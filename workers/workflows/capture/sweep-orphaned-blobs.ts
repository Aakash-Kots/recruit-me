import {
  CAPTURE_BLOB_SWEEP_CRON,
  CAPTURE_BLOB_SWEEP_RETRIES,
} from "@/lib/constants/capture";
import { executeSweepOrphanedCaptureBlobsActivity } from "../../activities/capture/sweep-orphaned-capture-blobs";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Deletion has no event to hang off, so the blobs it strands are swept on a
// clock; each run takes one batch and the next run picks up the rest.
/** Delete capture blobs whose scope is gone. */
export const sweepOrphanedCaptureBlobsFunction = inngest.createFunction(
  {
    id: "capture-sweep-orphaned-blobs",
    retries: CAPTURE_BLOB_SWEEP_RETRIES,
  },
  { cron: CAPTURE_BLOB_SWEEP_CRON },
  async ({ step }) => {
    await step.run("sweep-orphans", () =>
      executeSweepOrphanedCaptureBlobsActivity(),
    );
  },
);
