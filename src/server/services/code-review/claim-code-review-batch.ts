import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { dedupeEvalRunRequests } from "@/lib/helpers/code-review/dedupe-eval-run-requests";
import type { AssessmentEvalRunRequestedEvent } from "@/lib/schemas";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { claimEvalRun } from "@/server/services/assessment-evals/claim-eval-run";
import { failEvalRun } from "@/server/services/assessment-evals/fail-eval-run";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimCodeReviewBatchInput = {
  requests: readonly AssessmentEvalRunRequestedEvent[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// claimEvalRun moves the row to running before it looks up the owner, so a run
// whose assessment vanished is failed here rather than thrown: one bad run must
// not strand the rest of the batch in running.
/** Claim a batch's code-quality runs, dropping any that are stale, already claimed or orphaned. */
export async function claimCodeReviewBatch({
  requests,
  database = db,
}: ClaimCodeReviewBatchInput): Promise<ClaimedEvalRun[]> {
  const claims = await Promise.all(
    dedupeEvalRunRequests(requests).map(async ({ runId, attempt }) => {
      try {
        return await claimEvalRun({ runId, attempt, database });
      } catch (error) {
        if (!(error instanceof AssessmentNotFoundError)) throw error;
        await failEvalRun({ runId, attempt, error: error.message, database });
        return null;
      }
    }),
  );
  return claims.filter((claim): claim is ClaimedEvalRun => claim !== null);
}
