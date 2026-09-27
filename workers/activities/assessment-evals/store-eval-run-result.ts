import type { EvalJudgement } from "@/lib/types/assessment-evals";
import { storeEvalRunResult } from "@/server/services/assessment-evals/store-eval-run-result";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreEvalRunResultActivityInput = {
  runId: string;
  attempt: number;
  judgement: EvalJudgement;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Write a judgement onto the running run it belongs to. */
export async function executeStoreEvalRunResultActivity({
  runId,
  attempt,
  judgement,
}: StoreEvalRunResultActivityInput): Promise<void> {
  try {
    await storeEvalRunResult({ runId, attempt, judgement });
  } catch (error) {
    throw toInngestError(error);
  }
}
