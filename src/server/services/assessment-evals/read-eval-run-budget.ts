import { and, eq } from "drizzle-orm";
import { ASSESSMENT_EVAL_MAX_COST_NANO_USD } from "@/lib/constants/assessment-evals";
import { EvalRunNotFoundError } from "@/lib/errors/assessment-evals";
import type { EvalRunBudget } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadEvalRunBudgetInput = {
  runId: string;
  attempt: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** What one attempt of a run has spent, and what its eval's cap leaves it. */
export async function readEvalRunBudget({
  runId,
  attempt,
  database = db,
}: ReadEvalRunBudgetInput): Promise<EvalRunBudget> {
  const [run] = await database
    .select({
      eval: assessmentEvalRun.eval,
      costNanoUsd: assessmentEvalRun.costNanoUsd,
    })
    .from(assessmentEvalRun)
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.attempt, attempt),
      ),
    )
    .limit(1);
  if (run === undefined) throw new EvalRunNotFoundError();

  return {
    spentNanoUsd: run.costNanoUsd,
    remainingNanoUsd:
      ASSESSMENT_EVAL_MAX_COST_NANO_USD[run.eval] - run.costNanoUsd,
  };
}
