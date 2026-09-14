import type { ReasoningSnapshotTrigger } from "@/lib/enums/workbench";
import type { ClaimReasoningSnapshotResult } from "@/lib/types/workbench";
import { claimReasoningSnapshot } from "@/server/services/workbench/claim-reasoning-snapshot";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimReasoningSnapshotActivityInput = {
  assessmentId: string;
  trigger: ReasoningSnapshotTrigger;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Open a pending reasoning snapshot for one run, or null when a scheduled run has nothing new. */
export async function executeClaimReasoningSnapshotActivity({
  assessmentId,
  trigger,
}: ClaimReasoningSnapshotActivityInput): Promise<ClaimReasoningSnapshotResult | null> {
  try {
    return await claimReasoningSnapshot({ assessmentId, trigger });
  } catch (error) {
    throw toInngestError(error);
  }
}
