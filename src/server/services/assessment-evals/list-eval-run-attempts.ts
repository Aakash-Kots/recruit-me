import { desc, inArray } from "drizzle-orm";
import { toAssessmentEvalRunStatus } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type { EvalRunAttemptSummary } from "@/lib/types/assessment-evals";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRunAttempt } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListEvalRunAttemptsInput = {
  runIds: readonly string[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The attempts re-runs replaced on each run, newest first, keyed by run id. */
export async function listEvalRunAttempts({
  runIds,
  database,
}: ListEvalRunAttemptsInput): Promise<
  ReadonlyMap<string, EvalRunAttemptSummary[]>
> {
  if (runIds.length === 0) return new Map();

  const rows = await database
    .select({
      runId: assessmentEvalRunAttempt.runId,
      attempt: assessmentEvalRunAttempt.attempt,
      status: assessmentEvalRunAttempt.status,
      level: assessmentEvalRunAttempt.level,
      promptVersion: assessmentEvalRunAttempt.promptVersion,
      modelId: assessmentEvalRunAttempt.modelId,
      completedAt: assessmentEvalRunAttempt.completedAt,
    })
    .from(assessmentEvalRunAttempt)
    .where(inArray(assessmentEvalRunAttempt.runId, [...runIds]))
    .orderBy(desc(assessmentEvalRunAttempt.attempt));

  return rows.reduce(
    (byRun, { runId, ...row }) =>
      new Map(byRun).set(runId, [
        ...(byRun.get(runId) ?? []),
        { ...row, status: toAssessmentEvalRunStatus(row.status) },
      ]),
    new Map<string, EvalRunAttemptSummary[]>(),
  );
}
