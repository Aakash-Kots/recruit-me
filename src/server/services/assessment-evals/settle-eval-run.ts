import { and, eq } from "drizzle-orm";
import { ASSESSMENT_EVAL_SETTLE_SUMMARIES } from "@/lib/constants/assessment-evals";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { SettledEvalEligibility } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import { announceEvalRunFinished } from "@/server/services/assessment-evals/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettleEvalRunInput = SettledEvalEligibility & {
  runId: string;
  attempt: number;
  promptVersion: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Announces even when the guard matched nothing, so a retry after a lost send
// still requests the runs waiting on this one. Never call it inside a transaction.
/** Settle a running run that turned out to have nothing to judge, with the reason's fixed sentence and the prompt version it settled under. */
export async function settleEvalRun({
  runId,
  attempt,
  status,
  reason,
  promptVersion,
  database = db,
}: SettleEvalRunInput): Promise<void> {
  await database
    .update(assessmentEvalRun)
    .set({
      status,
      summary: ASSESSMENT_EVAL_SETTLE_SUMMARIES[reason],
      promptVersion,
      completedAt: new Date(),
    })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
        eq(assessmentEvalRun.attempt, attempt),
      ),
    );
  await announceEvalRunFinished({ runId, attempt, database });
}
