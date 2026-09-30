import { EvalRunEventKind } from "@/lib/enums/assessment-evals";
import type { AssessmentEvalRunRequestedEvent } from "@/lib/schemas";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { claimCodeReviewBatch } from "@/server/services/code-review/claim-code-review-batch";
import { recordCodeReviewServerEvent } from "@/server/services/code-review/record-code-review-server-event";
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
    const runs = await claimCodeReviewBatch({ requests });
    await recordCodeReviewServerEvent({
      runs,
      step: "claim",
      payload: { kind: EvalRunEventKind.Claimed },
    });
    return runs;
  } catch (error) {
    throw toInngestError(error);
  }
}
