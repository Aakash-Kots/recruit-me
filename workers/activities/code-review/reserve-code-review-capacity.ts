import { CODE_REVIEW_CAPACITY_ROUNDS } from "@/lib/constants/code-review";
import { EvalRunEventKind } from "@/lib/enums/assessment-evals";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { recordCodeReviewServerEvent } from "@/server/services/code-review/record-code-review-server-event";
import { reserveCodeReviewCapacity } from "@/server/services/code-review/reserve-code-review-capacity";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReserveCodeReviewCapacityActivityInput = {
  runs: ClaimedEvalRun[];
  batchId: string;
  /** One-based; the last round throws rather than asking the batch to wait. */
  round: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Reserve a review VM for a batch; false means wait a round, and the last round throws. */
export async function executeReserveCodeReviewCapacityActivity({
  runs,
  batchId,
  round,
}: ReserveCodeReviewCapacityActivityInput): Promise<boolean> {
  try {
    const isReserved = await reserveCodeReviewCapacity({
      runs,
      batchId,
      isLastRound: round >= CODE_REVIEW_CAPACITY_ROUNDS,
    });
    if (!isReserved) {
      await recordCodeReviewServerEvent({
        runs,
        step: `reserve-${round}`,
        payload: {
          kind: EvalRunEventKind.CapacityWaiting,
          round,
          maxRounds: CODE_REVIEW_CAPACITY_ROUNDS,
        },
      });
    }
    return isReserved;
  } catch (error) {
    throw toInngestError(error);
  }
}
