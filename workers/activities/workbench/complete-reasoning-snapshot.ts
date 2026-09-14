import { completeReasoningSnapshot } from "@/server/services/workbench/complete-reasoning-snapshot";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompleteReasoningSnapshotActivityInput = {
  snapshotId: string;
  /** Every chunk the slice held; more than the per-run cap leaves a remainder. */
  totalChunkCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Settle a reasoning snapshot completed, carrying any unprocessed chunks to the next run. */
export async function executeCompleteReasoningSnapshotActivity({
  snapshotId,
  totalChunkCount,
}: CompleteReasoningSnapshotActivityInput): Promise<void> {
  try {
    await completeReasoningSnapshot({ snapshotId, totalChunkCount });
  } catch (error) {
    throw toInngestError(error);
  }
}
