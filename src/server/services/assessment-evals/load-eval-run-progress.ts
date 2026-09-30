import { and, asc, eq } from "drizzle-orm";
import { EvalRunNotFoundError } from "@/lib/errors/assessment-evals";
import { toAssessmentEvalRunStatus } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type { EvalRunProgressSnapshot } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun, assessmentEvalRunEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadEvalRunProgressInput = {
  runId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Unauthorised: the caller must have passed findEvalRunForManager for this run.
/** A run's status, spend and current attempt's events, oldest first. */
export async function loadEvalRunProgress({
  runId,
  database = db,
}: LoadEvalRunProgressInput): Promise<EvalRunProgressSnapshot> {
  const [run] = await database
    .select({
      status: assessmentEvalRun.status,
      attempt: assessmentEvalRun.attempt,
      costNanoUsd: assessmentEvalRun.costNanoUsd,
      startedAt: assessmentEvalRun.startedAt,
    })
    .from(assessmentEvalRun)
    .where(eq(assessmentEvalRun.id, runId))
    .limit(1);
  if (run === undefined) throw new EvalRunNotFoundError();

  const events = await database
    .select({
      id: assessmentEvalRunEvent.id,
      payload: assessmentEvalRunEvent.payload,
      occurredAt: assessmentEvalRunEvent.occurredAt,
    })
    .from(assessmentEvalRunEvent)
    .where(
      and(
        eq(assessmentEvalRunEvent.runId, runId),
        eq(assessmentEvalRunEvent.attempt, run.attempt),
      ),
    )
    .orderBy(
      asc(assessmentEvalRunEvent.occurredAt),
      asc(assessmentEvalRunEvent.createdAt),
    );

  return { ...run, status: toAssessmentEvalRunStatus(run.status), events };
}
