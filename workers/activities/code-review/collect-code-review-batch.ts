import type {
  CollectedCodeReviewVerdict,
  StartedCodeReviewSlot,
} from "@/lib/types/code-review";
import { collectCodeReviewBatch } from "@/server/services/code-review/collect-code-review-batch";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CollectCodeReviewBatchActivityInput = {
  providerSandboxId: string;
  slots: StartedCodeReviewSlot[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// A judgement is a few KB, so eight stay far under Inngest's 4 MiB run state.
/** Read back and verify every slot of a batch into one verdict per run. */
export async function executeCollectCodeReviewBatchActivity({
  providerSandboxId,
  slots,
}: CollectCodeReviewBatchActivityInput): Promise<CollectedCodeReviewVerdict[]> {
  try {
    return await collectCodeReviewBatch({ providerSandboxId, slots });
  } catch (error) {
    throw toInngestError(error);
  }
}
