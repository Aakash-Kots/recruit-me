import { and, eq } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
  toAssessmentEvals,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type { EvalChainState } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadEvalChainStateInput = {
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read a submitted head's pinned evals and every run on it, for the upstream gate. */
export async function loadEvalChainState({
  assessmentId,
  headSha,
  database = db,
}: LoadEvalChainStateInput): Promise<EvalChainState> {
  const [owner] = await database
    .select({
      organizationId: assessment.organizationId,
      evals: assessment.evals,
    })
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);
  if (owner === undefined) throw new AssessmentNotFoundError();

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
        eq(assessmentEvalRun.assessmentId, assessmentId),
        eq(assessmentEvalRun.headSha, headSha),
      ),
    );

  return {
    organizationId: owner.organizationId,
    evals: toAssessmentEvals(owner.evals),
    runs: runs.map((run) => ({
      runId: run.runId,
      eval: toAssessmentEval(run.eval),
      status: toAssessmentEvalRunStatus(run.status),
      attempt: run.attempt,
    })),
  };
}
