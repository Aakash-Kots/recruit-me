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
  /** Null when the call reported no cost; nothing is added. */
  costNanoUsd: number | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Guarded by attempt and status, so a step retried after a re-run began never
// bills the new attempt for the old one's call.
/** Add one direct model call's cost to a running attempt's total. */
export async function addEvalRunCost({
  runId,
  attempt,
  costNanoUsd,
  database = db,
}: AddEvalRunCostInput): Promise<void> {
  if (costNanoUsd === null || costNanoUsd === 0) return;
  await database
    .update(assessmentEvalRun)
    .set({ costNanoUsd: sql`${assessmentEvalRun.costNanoUsd} + ${costNanoUsd}` })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.attempt, attempt),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
      ),
    );
}
