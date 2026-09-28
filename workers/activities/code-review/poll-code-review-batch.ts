import type { PolledCodeReviewBatch } from "@/lib/types/code-review";
import { pollCodeReviewBatch } from "@/server/services/code-review/poll-code-review-batch";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PollCodeReviewBatchActivityInput = {
  providerSandboxId: string;
  slotIndexes: number[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Which of a batch's slots are still running, or that the VM is gone. */
export async function executePollCodeReviewBatchActivity({
  providerSandboxId,
  slotIndexes,
}: PollCodeReviewBatchActivityInput): Promise<PolledCodeReviewBatch> {
  try {
    return await pollCodeReviewBatch({ providerSandboxId, slotIndexes });
  } catch (error) {
    throw toInngestError(error);
  }
}
