import { and, eq } from "drizzle-orm";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentEval } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimEvalRunInput = {
  runId: string;
  attempt: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Null when the row is not pending or has moved to a newer attempt: a replayed
// or stale event then verifies there is nothing to do rather than judging again.
/** Move a pending run to running for the attempt its event carries. */
export async function claimEvalRun({
  runId,
  attempt,
  database = db,
}: ClaimEvalRunInput): Promise<ClaimedEvalRun | null> {
  const [claimed] = await database
    .update(assessmentEvalRun)
    .set({ status: AssessmentEvalRunStatus.Running, startedAt: new Date() })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Pending),
        eq(assessmentEvalRun.attempt, attempt),
      ),
    )
    .returning({
      assessmentId: assessmentEvalRun.assessmentId,
      eval: assessmentEvalRun.eval,
      headSha: assessmentEvalRun.headSha,
    });

  if (claimed === undefined) return null;

  const [owner] = await database
    .select({ organizationId: assessment.organizationId })
    .from(assessment)
    .where(eq(assessment.id, claimed.assessmentId))
    .limit(1);

  if (owner === undefined) throw new AssessmentNotFoundError();

  return {
    runId,
    assessmentId: claimed.assessmentId,
    organizationId: owner.organizationId,
    eval: toAssessmentEval(claimed.eval),
    headSha: claimed.headSha,
    attempt,
  };
}
