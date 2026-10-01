import { and, count, countDistinct, eq, isNotNull, sql } from "drizzle-orm";
import { CODE_REVIEW_CAPACITY_LOCK_KEY } from "@/lib/constants/code-review";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { CodeReviewCapacityUnavailableError } from "@/lib/errors/code-review";
import {
  hasCodeReviewCapacity,
  toReservedSandboxId,
} from "@/lib/helpers/code-review/code-review-capacity";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReserveCodeReviewCapacityInput = {
  runs: readonly ClaimedEvalRun[];
  /** The Inngest run id, so a retried step re-finds its own reservation. */
  batchId: string;
  /** On the last round a full house throws instead of asking the batch to wait again. */
  isLastRound: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Inngest concurrency counts executing steps, not sleeping functions, so it
// cannot cap live VMs; this counts them in Postgres instead. Each running
// code-eval run carries its VM's id, or a reservation until it has one, so
// distinct ids are distinct VMs. The advisory lock keeps two batches from
// taking the last place at once.
/** Reserve one review VM's worth of capacity for a batch, or report the house full. */
export async function reserveCodeReviewCapacity({
  runs,
  batchId,
  isLastRound,
  database = db,
}: ReserveCodeReviewCapacityInput): Promise<boolean> {
  const reservedSandboxId = toReservedSandboxId(batchId);

  return database.transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext(${CODE_REVIEW_CAPACITY_LOCK_KEY}))`,
    );

    const runningCodeReviews = and(
      eq(assessmentEvalRun.eval, AssessmentEval.Code),
      eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
    );

    const [held] = await transaction
      .select({ count: count() })
      .from(assessmentEvalRun)
      .where(
        and(
          runningCodeReviews,
          eq(assessmentEvalRun.providerSandboxId, reservedSandboxId),
        ),
      );
    if ((held?.count ?? 0) > 0) return true;

    const [live] = await transaction
      .select({ count: countDistinct(assessmentEvalRun.providerSandboxId) })
      .from(assessmentEvalRun)
      .where(
        and(runningCodeReviews, isNotNull(assessmentEvalRun.providerSandboxId)),
      );
    if (!hasCodeReviewCapacity(live?.count ?? 0)) {
      if (isLastRound) throw new CodeReviewCapacityUnavailableError();
      return false;
    }

    // Guarded per run on its claimed attempt; a run that left running since the
    // claim simply isn't stamped.
    for (const run of runs) {
      await transaction
        .update(assessmentEvalRun)
        .set({ providerSandboxId: reservedSandboxId })
        .where(
          and(
            eq(assessmentEvalRun.id, run.runId),
            eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
            eq(assessmentEvalRun.attempt, run.attempt),
          ),
        );
    }
    return true;
  });
}
