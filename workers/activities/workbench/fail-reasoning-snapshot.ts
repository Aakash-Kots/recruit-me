import { failReasoningSnapshot } from "@/server/services/workbench/fail-reasoning-snapshot";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailReasoningSnapshotActivityInput = {
  assessmentId: string;
  error: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Settle a run's pending reasoning snapshot as failed after the worker gave up. */
export async function executeFailReasoningSnapshotActivity({
  assessmentId,
  error,
}: FailReasoningSnapshotActivityInput): Promise<void> {
  try {
    await failReasoningSnapshot({ assessmentId, error });
  } catch (activityError) {
    throw toInngestError(activityError);
  }
}
