import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { abandonCodeReviewBatch } from "@/server/services/code-review/abandon-code-review-batch";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AbandonCodeReviewBatchActivityInput = {
  runs: ClaimedEvalRun[];
  error: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Kill a failed batch's VM and fail every run it still holds. */
export async function executeAbandonCodeReviewBatchActivity({
  runs,
  error,
}: AbandonCodeReviewBatchActivityInput): Promise<void> {
  try {
    await abandonCodeReviewBatch({ runs, error });
  } catch (activityError) {
    throw toInngestError(activityError);
  }
}
