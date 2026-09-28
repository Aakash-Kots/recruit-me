import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import type { StartedCodeReviewBatch } from "@/lib/types/code-review";
import { startCodeReviewBatch } from "@/server/services/code-review/start-code-review-batch";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartCodeReviewBatchActivityInput = {
  runs: ClaimedEvalRun[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Start one review VM with a slot per run; the tokens stay in the VM, never in the result. */
export async function executeStartCodeReviewBatchActivity({
  runs,
}: StartCodeReviewBatchActivityInput): Promise<StartedCodeReviewBatch> {
  try {
    return await startCodeReviewBatch({ runs });
  } catch (error) {
    throw toInngestError(error);
  }
}
