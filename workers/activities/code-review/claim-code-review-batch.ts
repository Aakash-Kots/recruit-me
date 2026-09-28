import type { AssessmentEvalRunRequestedEvent } from "@/lib/schemas";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { claimCodeReviewBatch } from "@/server/services/code-review/claim-code-review-batch";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimCodeReviewBatchActivityInput = {
  requests: AssessmentEvalRunRequestedEvent[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Claim a batch's code-quality runs; only the ones this batch now owns come back. */
export async function executeClaimCodeReviewBatchActivity({
  requests,
}: ClaimCodeReviewBatchActivityInput): Promise<ClaimedEvalRun[]> {
  try {
    return await claimCodeReviewBatch({ requests });
  } catch (error) {
    throw toInngestError(error);
  }
}
