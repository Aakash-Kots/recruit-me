import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { reserveCodeReviewCapacity } from "@/server/services/code-review/reserve-code-review-capacity";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReserveCodeReviewCapacityActivityInput = {
  runs: ClaimedEvalRun[];
  batchId: string;
  isLastRound: boolean;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Reserve a review VM for a batch; false means wait a round, and the last round throws. */
export async function executeReserveCodeReviewCapacityActivity({
  runs,
  batchId,
  isLastRound,
}: ReserveCodeReviewCapacityActivityInput): Promise<boolean> {
  try {
    return await reserveCodeReviewCapacity({ runs, batchId, isLastRound });
  } catch (error) {
    throw toInngestError(error);
  }
}
