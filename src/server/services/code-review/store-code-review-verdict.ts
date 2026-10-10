import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { CodeReviewSlotVerdictKind } from "@/lib/enums/code-review";
import type { CollectedCodeReviewVerdict } from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import { failEvalRun } from "@/server/services/assessment-evals/fail-eval-run";
import { announceEvalRunFinished } from "@/server/services/assessment-evals/helpers";
import { settleEvalRun } from "@/server/services/assessment-evals/settle-eval-run";
import { storeEvalRunResult } from "@/server/services/assessment-evals/store-eval-run-result";
import { recordCodeReviewScope } from "@/server/services/code-review/record-code-review-scope";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreCodeReviewVerdictInput = CollectedCodeReviewVerdict & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every writer is guarded on running and the attempt, so a replayed store, or
// one for a run that was re-run meanwhile, is a no-op.
/** Write one collected verdict through the terminal writer its kind names. */
export async function storeCodeReviewVerdict({
  runId,
  attempt,
  verdict,
  database = db,
}: StoreCodeReviewVerdictInput): Promise<void> {
  switch (verdict.kind) {
    case CodeReviewSlotVerdictKind.Judged:
      // Scope first: storeEvalRunResult leaves running, after which the scope
      // write's guard would no longer match.
      await database.transaction(async (transaction) => {
        await recordCodeReviewScope({
          runId,
          attempt,
          scope: verdict.scope,
          database: transaction,
        });
        await storeEvalRunResult({
          runId,
          attempt,
          judgement: verdict.judgement,
          database: transaction,
        });
      });
      // Outside the transaction, so a rolled-back store is never announced.
      await announceEvalRunFinished({ runId, attempt, database });
      return;
    case CodeReviewSlotVerdictKind.Settled:
      await settleEvalRun({
        runId,
        attempt,
        ...verdict.settle,
        promptVersion: CODE_EVAL_PROMPT_VERSION,
        database,
      });
      return;
    case CodeReviewSlotVerdictKind.Failed:
      await failEvalRun({ runId, attempt, error: verdict.error, database });
      return;
  }
}
