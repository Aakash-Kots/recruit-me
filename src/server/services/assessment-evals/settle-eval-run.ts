import { and, eq } from "drizzle-orm";
import { ASSESSMENT_EVAL_SETTLE_SUMMARIES } from "@/lib/constants/assessment-evals";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { SettledEvalEligibility } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettleEvalRunInput = SettledEvalEligibility & {
  runId: string;
  attempt: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Settle a running run that turned out to have nothing to judge, with the reason's fixed sentence. */
export async function settleEvalRun({
  runId,
  attempt,
  status,
  reason,
  database = db,
}: SettleEvalRunInput): Promise<void> {
  await database
    .update(assessmentEvalRun)
    .set({
      status,
      summary: ASSESSMENT_EVAL_SETTLE_SUMMARIES[reason],
      completedAt: new Date(),
    })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
        eq(assessmentEvalRun.attempt, attempt),
      ),
    );
}
