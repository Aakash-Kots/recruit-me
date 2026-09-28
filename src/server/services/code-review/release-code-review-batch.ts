import type { StartedCodeReviewSlot } from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import { killReviewSandbox } from "@/server/sandbox/e2b-review-sandbox";
import { revokeEvalRunToken } from "@/server/services/assessment-evals/revoke-eval-run-token";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReleaseCodeReviewBatchInput = {
  providerSandboxId: string;
  slots: readonly StartedCodeReviewSlot[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Its own step, after collect is checkpointed, so a retry here can never cost a
// verdict. Both halves are idempotent.
/** Kill a batch's review VM and forget every slot's model-proxy token. */
export async function releaseCodeReviewBatch({
  providerSandboxId,
  slots,
  database = db,
}: ReleaseCodeReviewBatchInput): Promise<void> {
  await killReviewSandbox({ providerSandboxId });
  await Promise.all(slots.map(({ runId }) => revokeEvalRunToken({ runId, database })));
}
