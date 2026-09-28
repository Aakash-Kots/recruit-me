import { inArray } from "drizzle-orm";
import { listRealReviewSandboxIds } from "@/lib/helpers/code-review/code-review-capacity";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import { killReviewSandbox } from "@/server/sandbox/e2b-review-sandbox";
import { failEvalRun } from "@/server/services/assessment-evals/fail-eval-run";
import { revokeEvalRunToken } from "@/server/services/assessment-evals/revoke-eval-run-token";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AbandonCodeReviewBatchInput = {
  runs: readonly ClaimedEvalRun[];
  error: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only rows still at the batch's attempt are touched: a run re-run meanwhile may
// carry a newer batch's VM, which is not ours to kill. Runs already stored stay
// stored, since failEvalRun is guarded on an in-flight status. Idempotent.
/** Give up on a batch: kill its VM, forget its tokens and fail every run still in flight. */
export async function abandonCodeReviewBatch({
  runs,
  error,
  database = db,
}: AbandonCodeReviewBatchInput): Promise<void> {
  if (runs.length === 0) return;

  const rows = await database
    .select({
      id: assessmentEvalRun.id,
      attempt: assessmentEvalRun.attempt,
      providerSandboxId: assessmentEvalRun.providerSandboxId,
    })
    .from(assessmentEvalRun)
    .where(inArray(assessmentEvalRun.id, runs.map((run) => run.runId)));
  const ownRows = rows.filter((row) =>
    runs.some((run) => run.runId === row.id && run.attempt === row.attempt),
  );

  await Promise.all(
    listRealReviewSandboxIds(ownRows.map((row) => row.providerSandboxId)).map(
      (providerSandboxId) => killReviewSandbox({ providerSandboxId }),
    ),
  );

  await Promise.all(
    ownRows.map(async ({ id, attempt }) => {
      await failEvalRun({
        runId: id,
        attempt,
        error: `The review was abandoned: ${error}`,
        database,
      });
      await revokeEvalRunToken({ runId: id, database });
    }),
  );
}
