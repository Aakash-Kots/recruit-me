import type { StartedCodeReviewSlot } from "@/lib/types/code-review";
import { releaseCodeReviewBatch } from "@/server/services/code-review/release-code-review-batch";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReleaseCodeReviewBatchActivityInput = {
  providerSandboxId: string;
  slots: StartedCodeReviewSlot[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Kill a batch's review VM and forget its slots' model-proxy tokens. */
export async function executeReleaseCodeReviewBatchActivity({
  providerSandboxId,
  slots,
}: ReleaseCodeReviewBatchActivityInput): Promise<void> {
  try {
    await releaseCodeReviewBatch({ providerSandboxId, slots });
  } catch (error) {
    throw toInngestError(error);
  }
}
