import { and, eq, inArray, lt } from "drizzle-orm";
import { CODE_REVIEW_STUCK_AFTER_MS } from "@/lib/constants/code-review";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { listRealReviewSandboxIds } from "@/lib/helpers/code-review/code-review-capacity";
import type { ReconciledStuckCodeReviews } from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import { killReviewSandbox } from "@/server/sandbox/e2b-review-sandbox";
import { announceEvalRunFinished } from "@/server/services/assessment-evals/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReconcileStuckCodeReviewsInput = {
  now?: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STUCK_REVIEW_ERROR = "The review did not finish.";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The backstop for a batch whose own abandon never ran: a claim that failed
// outright, an onFailure that only saw the first event, or a function the
// platform lost. Leaked compute has its own backstop in the VM's timeout kill.
/** Fail code-eval runs stuck in running, killing any VM they still hold. */
export async function reconcileStuckCodeReviews({
  now = new Date(),
  database = db,
}: ReconcileStuckCodeReviewsInput = {}): Promise<ReconciledStuckCodeReviews> {
  const stuckBefore = new Date(now.getTime() - CODE_REVIEW_STUCK_AFTER_MS);
  const stuck = and(
    eq(assessmentEvalRun.eval, AssessmentEval.Code),
    eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
    lt(assessmentEvalRun.startedAt, stuckBefore),
  );

  const rows = await database
    .select({
      id: assessmentEvalRun.id,
      providerSandboxId: assessmentEvalRun.providerSandboxId,
    })
    .from(assessmentEvalRun)
    .where(stuck);
  if (rows.length === 0) return { failedRuns: 0, killedSandboxes: 0 };

  const sandboxIds = listRealReviewSandboxIds(
    rows.map((row) => row.providerSandboxId),
  );
  await Promise.all(
    sandboxIds.map((providerSandboxId) =>
      killReviewSandbox({ providerSandboxId }),
    ),
  );

  const failed = await database
    .update(assessmentEvalRun)
    .set({
      status: AssessmentEvalRunStatus.Failed,
      error: STUCK_REVIEW_ERROR,
      completedAt: now,
      tokenHash: null,
    })
    .where(
      and(
        stuck,
        inArray(
          assessmentEvalRun.id,
          rows.map((row) => row.id),
        ),
      ),
    )
    .returning({
      id: assessmentEvalRun.id,
      attempt: assessmentEvalRun.attempt,
    });
  await Promise.all(
    failed.map(({ id, attempt }) =>
      announceEvalRunFinished({ runId: id, attempt, database }),
    ),
  );

  return { failedRuns: failed.length, killedSandboxes: sandboxIds.length };
}
