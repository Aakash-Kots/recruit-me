import type { ListReasoningSnapshotCandidatesResult } from "@/lib/types/workbench";
import { listReasoningSnapshotCandidates } from "@/server/services/workbench/list-reasoning-snapshot-candidates";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Decide which assessments the cron fans a reasoning snapshot out to, sweeping orphans first. */
export async function executeListReasoningSnapshotCandidatesActivity(): Promise<ListReasoningSnapshotCandidatesResult> {
  try {
    return await listReasoningSnapshotCandidates();
  } catch (error) {
    throw toInngestError(error);
  }
}
