import { and, eq, sql } from "drizzle-orm";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddEvalRunCostInput = {
  runId: string;
  attempt: number;
  /** Null when the serving model has no price; billed as zero and logged. */
  costNanoUsd: number | null;
  modelId: string;
  providerSlug: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Never ledgers: every caller's completion client already wrote the call's
// llm_usage row, and a second one would count it twice.
/** Add one model call's cost to a running attempt and stamp what served it. */
export async function addEvalRunCost({
  runId,
  attempt,
  costNanoUsd,
  modelId,
  providerSlug,
  database = db,
}: AddEvalRunCostInput): Promise<void> {
  // An unpriced model is a config bug, not a free call, so it's said out loud.
  if (costNanoUsd === null) {
    console.error(
      `[add-eval-run-cost] run ${runId} attempt ${attempt} billed 0 for an unpriced call to ${modelId}`,
    );
  }

  await database
    .update(assessmentEvalRun)
    .set({
      costNanoUsd: sql`${assessmentEvalRun.costNanoUsd} + ${costNanoUsd ?? 0}`,
      modelId,
      providerSlug,
    })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.attempt, attempt),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
      ),
    );
}
