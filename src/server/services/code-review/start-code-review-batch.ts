import { inArray } from "drizzle-orm";
import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { CODE_REVIEW_SANDBOX_TIMEOUT_MS } from "@/lib/constants/code-review";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewBaselineMissingError,
  CodeReviewCloneUnavailableError,
} from "@/lib/errors/code-review";
import { listRealReviewSandboxIds } from "@/lib/helpers/code-review/code-review-capacity";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import type {
  StartedCodeReviewBatch,
  StartedCodeReviewSlot,
} from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import {
  createReviewSandbox,
  killReviewSandbox,
} from "@/server/sandbox/e2b-review-sandbox";
import { failEvalRun } from "@/server/services/assessment-evals/fail-eval-run";
import { revokeEvalRunToken } from "@/server/services/assessment-evals/revoke-eval-run-token";
import { settleEvalRun } from "@/server/services/assessment-evals/settle-eval-run";
import { startCodeReviewSlot } from "@/server/services/code-review/start-code-review-slot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartCodeReviewBatchInput = {
  runs: readonly ClaimedEvalRun[];
  database?: DbOrTransaction;
};

type SettleUnstartedRunInput = {
  run: ClaimedEvalRun;
  reason: unknown;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A missing baseline or a vanished submission will never review, so the run
// settles with its fixed sentence; anything else fails it with the reason.
/** Settle or fail a run whose slot did not start. */
async function settleUnstartedRun({
  run,
  reason,
  database,
}: SettleUnstartedRunInput): Promise<void> {
  const { runId, attempt } = run;
  if (reason instanceof CodeReviewBaselineMissingError) {
    await settleEvalRun({
      runId,
      attempt,
      status: AssessmentEvalRunStatus.Skipped,
      reason: AssessmentEvalSettleReason.NoBaseline,
      promptVersion: CODE_EVAL_PROMPT_VERSION,
      database,
    });
    return;
  }
  if (reason instanceof CodeReviewCloneUnavailableError) {
    await settleEvalRun({
      runId,
      attempt,
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.CompareUnavailable,
      promptVersion: CODE_EVAL_PROMPT_VERSION,
      database,
    });
    return;
  }
  const error = reason instanceof Error ? reason.message : String(reason);
  await failEvalRun({ runId, attempt, error, database });
  await revokeEvalRunToken({ runId, database });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Retry-safe: an earlier try of this step may have left a VM stamped on some of
// these runs, and settled others, so it kills that VM and starts only the runs
// still running at this attempt. Once a VM exists, every exit either hands it
// back in the result or kills it.
/** Start one review VM with a slot per still-running run, settling each run whose slot failed. */
export async function startCodeReviewBatch({
  runs,
  database = db,
}: StartCodeReviewBatchInput): Promise<StartedCodeReviewBatch> {
  const rows =
    runs.length === 0
      ? []
      : await database
          .select({
            id: assessmentEvalRun.id,
            attempt: assessmentEvalRun.attempt,
            status: assessmentEvalRun.status,
            providerSandboxId: assessmentEvalRun.providerSandboxId,
          })
          .from(assessmentEvalRun)
          .where(
            inArray(
              assessmentEvalRun.id,
              runs.map((run) => run.runId),
            ),
          );
  const ownRows = rows.filter((row) =>
    runs.some((run) => run.runId === row.id && run.attempt === row.attempt),
  );

  await Promise.all(
    listRealReviewSandboxIds(ownRows.map((row) => row.providerSandboxId)).map(
      (providerSandboxId) => killReviewSandbox({ providerSandboxId }),
    ),
  );

  const startable = runs.filter((run) =>
    ownRows.some(
      (row) =>
        row.id === run.runId && row.status === AssessmentEvalRunStatus.Running,
    ),
  );
  if (startable.length === 0) return { providerSandboxId: null, slots: [] };

  const sandbox = await createReviewSandbox({
    timeoutMs: CODE_REVIEW_SANDBOX_TIMEOUT_MS,
  });
  try {
    const settled = await Promise.allSettled(
      startable.map((run, slotIndex) =>
        startCodeReviewSlot({ sandbox, run, slotIndex, database }),
      ),
    );

    const unstarted = startable.flatMap((run, index) => {
      const result = settled[index];
      return result?.status === "rejected"
        ? [{ run, reason: result.reason }]
        : [];
    });
    for (const { run, reason } of unstarted) {
      await settleUnstartedRun({ run, reason, database });
    }

    const slots = settled.flatMap((result): StartedCodeReviewSlot[] =>
      result.status === "fulfilled" ? [result.value] : [],
    );

    if (slots.length === 0) {
      await sandbox.kill();
      return { providerSandboxId: null, slots: [] };
    }
    return { providerSandboxId: sandbox.providerSandboxId, slots };
  } catch (error) {
    // Best-effort: the VM's own timeout kill backstops a failed kill here, and
    // the original error is the one worth surfacing.
    await sandbox.kill().catch(() => undefined);
    throw error;
  }
}
