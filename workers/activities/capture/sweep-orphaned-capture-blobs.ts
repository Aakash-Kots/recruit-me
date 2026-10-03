import type { SweptOrphanedCaptureBlobs } from "@/lib/types/capture";
import { sweepOrphanedCaptureBlobs } from "@/server/services/capture/sweep-orphaned-capture-blobs";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Every failure here is a storage or database call a later attempt can fix, so
// nothing is translated into a permanent failure.
/** Delete capture blobs left behind by deleted attempts and workspaces. */
export async function executeSweepOrphanedCaptureBlobsActivity(): Promise<SweptOrphanedCaptureBlobs> {
  return sweepOrphanedCaptureBlobs();
}
