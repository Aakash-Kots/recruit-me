import { and, eq } from "drizzle-orm";
import { ASSESSMENT_EVAL_SETTLE_SUMMARIES } from "@/lib/constants/assessment-evals";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { resolveEvalEligibility } from "@/lib/helpers/assessment-evals/resolve-eval-eligibility";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type {
  CreatedEvalRuns,
  EvalOrchestrationContext,
} from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateEvalRunsInput = {
  context: EvalOrchestrationContext;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Returns every row for the submission, not only the ones this call inserted,
// so a replayed step resends them and the run event ids dedupe. Runs born
// settled are not announced: the caller gates its own requests on them.
/** Create one run per pinned eval for a submission, settling the ineligible ones at birth. */
export async function createEvalRuns({
  context,
  database = db,
}: CreateEvalRunsInput): Promise<CreatedEvalRuns> {
  const now = new Date();
  const rows = context.evals.map((evalKey) => {
    const eligibility = resolveEvalEligibility({
      eval: evalKey,
      environment: context.environment,
      headSha: context.headSha,
      baselineSha: context.baselineSha,
    });
    const base = {
      assessmentId: context.assessmentId,
      eval: evalKey,
      headSha: context.headSha,
    };
    return eligibility.status === AssessmentEvalRunStatus.Pending
      ? { ...base, status: eligibility.status }
      : {
          ...base,
          status: eligibility.status,
          summary: ASSESSMENT_EVAL_SETTLE_SUMMARIES[eligibility.reason],
          completedAt: now,
        };
  });

  if (rows.length > 0) {
    await database
      .insert(assessmentEvalRun)
      .values(rows)
      .onConflictDoNothing({
        target: [
          assessmentEvalRun.assessmentId,
          assessmentEvalRun.eval,
          assessmentEvalRun.headSha,
        ],
      });
  }

  const runs = await database
    .select({
      runId: assessmentEvalRun.id,
      eval: assessmentEvalRun.eval,
      status: assessmentEvalRun.status,
      attempt: assessmentEvalRun.attempt,
    })
    .from(assessmentEvalRun)
    .where(
      and(
        eq(assessmentEvalRun.assessmentId, context.assessmentId),
        eq(assessmentEvalRun.headSha, context.headSha),
      ),
    );

  return {
    organizationId: context.organizationId,
    runs: runs.map((run) => ({
      runId: run.runId,
      eval: toAssessmentEval(run.eval),
      status: toAssessmentEvalRunStatus(run.status),
      attempt: run.attempt,
    })),
  };
}
