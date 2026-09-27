import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { claimEvalRun } from "@/server/services/assessment-evals/claim-eval-run";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimEvalRunActivityInput = {
  runId: string;
  attempt: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Move a pending run to running for the attempt its event carries, or null when it is not ours. */
export async function executeClaimEvalRunActivity({
  runId,
  attempt,
}: ClaimEvalRunActivityInput): Promise<ClaimedEvalRun | null> {
  try {
    return await claimEvalRun({ runId, attempt });
  } catch (error) {
    throw toInngestError(error);
  }
}
