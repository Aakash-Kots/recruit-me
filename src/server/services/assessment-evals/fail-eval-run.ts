import { and, eq, inArray } from "drizzle-orm";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import { announceEvalRunFinished } from "@/server/services/assessment-evals/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailEvalRunInput = {
  runId: string;
  attempt: number;
  error: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped to an in-flight status and the event's attempt, so a late onFailure
// cannot overwrite a settled row or a newer attempt's re-run. Announces either
// way, as settleEvalRun does; never call it inside a transaction.
/** Settle an in-flight run as failed after its worker gave up. */
export async function failEvalRun({
  runId,
  attempt,
  error,
  database = db,
}: FailEvalRunInput): Promise<void> {
  await database
    .update(assessmentEvalRun)
    .set({
      status: AssessmentEvalRunStatus.Failed,
      error,
      completedAt: new Date(),
    })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        inArray(assessmentEvalRun.status, [
          AssessmentEvalRunStatus.Pending,
          AssessmentEvalRunStatus.Running,
        ]),
        eq(assessmentEvalRun.attempt, attempt),
      ),
    );
  await announceEvalRunFinished({ runId, attempt, database });
}
