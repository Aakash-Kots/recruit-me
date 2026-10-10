import { and, eq, inArray } from "drizzle-orm";
import { parseArgs } from "node:util";
import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import {
  CODE_REVIEW_SANDBOX_TIMEOUT_MS,
  CODE_REVIEW_SLOT_USERS,
} from "@/lib/constants/code-review";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewSlotOutcome,
  CodeReviewSlotVerdictKind,
} from "@/lib/enums/code-review";
import { toCodeReviewVerdict } from "@/lib/helpers/code-review/to-code-review-verdict";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import type {
  CodeReviewSlotResult,
  ReviewSandbox,
} from "@/lib/types/code-review";
import { db } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";
import { createReviewSandbox } from "@/server/sandbox/e2b-review-sandbox";
import { failEvalRun } from "@/server/services/assessment-evals/fail-eval-run";
import { revokeEvalRunToken } from "@/server/services/assessment-evals/revoke-eval-run-token";
import { settleEvalRun } from "@/server/services/assessment-evals/settle-eval-run";
import { storeEvalRunResult } from "@/server/services/assessment-evals/store-eval-run-result";
import { readCodeReviewSlot } from "@/server/services/code-review/read-code-review-slot";
import { readEvalRunProvenance } from "@/server/services/code-review/read-eval-run-provenance";
import { recordCodeReviewScope } from "@/server/services/code-review/record-code-review-scope";
import { startCodeReviewSlot } from "@/server/services/code-review/start-code-review-slot";

// Runs one real agent code review per given assessment, each in its own slot of
// one review VM, and stores the results as a real attempt would. Each run holds
// one proxy token, so filling n slots (S9) takes n distinct submitted assessments.

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SlotRun = {
  run: ClaimedEvalRun;
  slotIndex: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const POLL_INTERVAL_MS = 10_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Put the assessment's code-eval run on its submitted head into running, on a new attempt, without an event. */
async function claimForSmoke(assessmentId: string): Promise<ClaimedEvalRun> {
  const [row] = await db
    .select({
      runId: assessmentEvalRun.id,
      attempt: assessmentEvalRun.attempt,
      headSha: assessmentEvalRun.headSha,
      organizationId: assessment.organizationId,
    })
    .from(assessmentEvalRun)
    .innerJoin(assessment, eq(assessment.id, assessmentEvalRun.assessmentId))
    .where(
      and(
        eq(assessmentEvalRun.assessmentId, assessmentId),
        eq(assessmentEvalRun.eval, AssessmentEval.Code),
        eq(assessmentEvalRun.headSha, assessment.submissionHeadSha),
      ),
    )
    .limit(1);
  if (row === undefined) {
    throw new Error(
      `Assessment ${assessmentId} has no code-eval run on its submitted head`,
    );
  }

  const attempt = row.attempt + 1;
  const [claimed] = await db
    .update(assessmentEvalRun)
    .set({
      status: AssessmentEvalRunStatus.Running,
      attempt,
      startedAt: new Date(),
      completedAt: null,
      error: null,
      tokenHash: null,
      costNanoUsd: 0,
      providerSandboxId: null,
      modelId: null,
      providerSlug: null,
    })
    .where(
      and(
        eq(assessmentEvalRun.id, row.runId),
        eq(assessmentEvalRun.attempt, row.attempt),
      ),
    )
    .returning({ id: assessmentEvalRun.id });
  if (claimed === undefined)
    throw new Error(`Run ${row.runId} moved while it was being claimed`);

  return {
    runId: row.runId,
    assessmentId,
    organizationId: row.organizationId,
    eval: AssessmentEval.Code,
    headSha: row.headSha,
    attempt,
  };
}

/** Print what the slot's verdict would show on the answer board. */
function printVerdict(
  slotRun: SlotRun,
  result: CodeReviewSlotResult,
  costNanoUsd: number,
): void {
  console.log(
    `\n=== slot ${slotRun.slotIndex} · run ${slotRun.run.runId} · ${result.outcome}`,
  );
  console.log(`cost: $${(costNanoUsd / 1e9).toFixed(4)}`);
  if (result.outcome === CodeReviewSlotOutcome.Completed) {
    const { report } = result;
    console.log(
      `steps: ${report.steps} (capped: ${report.wasCapped}) · attempts: ${report.attempts}`,
    );
    console.log(
      `opened ${report.openedPaths.length} of ${report.scopePaths.length} scope paths`,
    );
  }
}

/** Store one finished slot's verdict on its run, as the orchestrator will. */
async function storeSlot(
  slotRun: SlotRun,
  result: CodeReviewSlotResult,
): Promise<void> {
  const { runId, attempt } = slotRun.run;
  const provenance = await readEvalRunProvenance({ runId });
  const verdict = toCodeReviewVerdict({ result, ...provenance });

  switch (verdict.kind) {
    case CodeReviewSlotVerdictKind.Judged: {
      await recordCodeReviewScope({ runId, attempt, scope: verdict.scope });
      await storeEvalRunResult({
        runId,
        attempt,
        judgement: verdict.judgement,
      });
      console.log(
        `stored ${verdict.judgement.status} · model ${provenance.modelId}`,
      );
      if (verdict.judgement.status === AssessmentEvalRunStatus.CitationFailed) {
        console.log(verdict.judgement.error);
        return;
      }
      console.log(
        `level ${verdict.judgement.level}: ${verdict.judgement.summary}`,
      );
      for (const dimension of verdict.judgement.dimensions) {
        console.log(
          `  ${dimension.key} ${dimension.level}: ${JSON.stringify(dimension.citations)}`,
        );
      }
      console.log(
        `unreviewed: ${verdict.scope.unreviewedPaths.join(", ") || "none"}`,
      );
      return;
    }
    case CodeReviewSlotVerdictKind.Settled:
      await settleEvalRun({
        runId,
        attempt,
        ...verdict.settle,
        promptVersion: CODE_EVAL_PROMPT_VERSION,
      });
      console.log(
        `settled ${verdict.settle.status} (${verdict.settle.reason})`,
      );
      return;
    case CodeReviewSlotVerdictKind.Failed:
      await failEvalRun({ runId, attempt, error: verdict.error });
      console.log(`failed: ${verdict.error}`);
      return;
  }
}

/** Print the VM's memory and the slot processes, for sizing slots per VM. */
async function printVmUsage(sandbox: ReviewSandbox): Promise<void> {
  const usage = await sandbox.run({
    command: "free -m && ps -eo user,rss,comm --sort=-rss | head -20",
    user: "root",
    timeoutMs: 30_000,
  });
  console.log(usage.stdout);
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: {
    assessment: { type: "string", multiple: true },
    keep: { type: "boolean", default: false },
  },
  strict: true,
});

const assessmentIds = [...new Set(values.assessment ?? [])];
if (
  assessmentIds.length === 0 ||
  assessmentIds.length > CODE_REVIEW_SLOT_USERS.length
) {
  console.error(
    `Usage: bun scripts/dev/smoke-code-review.ts --assessment <id> [--assessment <id> …] [--keep] (1–${CODE_REVIEW_SLOT_USERS.length} distinct)`,
  );
  process.exit(1);
}

const slotRuns: SlotRun[] = [];
for (const [slotIndex, assessmentId] of assessmentIds.entries()) {
  slotRuns.push({ run: await claimForSmoke(assessmentId), slotIndex });
}

const sandbox = await createReviewSandbox({
  timeoutMs: CODE_REVIEW_SANDBOX_TIMEOUT_MS,
});
console.log(`review VM: ${sandbox.providerSandboxId}`);
const startedAt = Date.now();

try {
  const pending = new Map<number, SlotRun>();
  for (const slotRun of slotRuns) {
    try {
      await startCodeReviewSlot({
        sandbox,
        run: slotRun.run,
        slotIndex: slotRun.slotIndex,
      });
      pending.set(slotRun.slotIndex, slotRun);
      console.log(
        `slot ${slotRun.slotIndex}: started run ${slotRun.run.runId}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await failEvalRun({
        runId: slotRun.run.runId,
        attempt: slotRun.run.attempt,
        error: message,
      });
      console.error(`slot ${slotRun.slotIndex}: could not start: ${message}`);
    }
  }

  while (pending.size > 0) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000);
    const costs = await db
      .select({
        id: assessmentEvalRun.id,
        costNanoUsd: assessmentEvalRun.costNanoUsd,
      })
      .from(assessmentEvalRun)
      .where(
        inArray(
          assessmentEvalRun.id,
          [...pending.values()].map((slot) => slot.run.runId),
        ),
      );
    const costByRunId = new Map(
      costs.map((cost) => [cost.id, cost.costNanoUsd]),
    );
    const totalNanoUsd = costs.reduce((sum, cost) => sum + cost.costNanoUsd, 0);
    console.log(
      `${elapsedSeconds}s · ${pending.size} running · $${(totalNanoUsd / 1e9).toFixed(4)}`,
    );
    if (values.keep) await printVmUsage(sandbox);

    const timedOut = Date.now() - startedAt > CODE_REVIEW_SANDBOX_TIMEOUT_MS;
    for (const [slotIndex, slotRun] of [...pending.entries()]) {
      const read = await readCodeReviewSlot({ sandbox, slotIndex });
      const result: CodeReviewSlotResult | null =
        read ??
        (timedOut
          ? {
              outcome: CodeReviewSlotOutcome.TimedOut,
              error: "The slot never wrote its outcome",
            }
          : null);
      if (result === null) continue;
      pending.delete(slotIndex);
      printVerdict(slotRun, result, costByRunId.get(slotRun.run.runId) ?? 0);
      await storeSlot(slotRun, result);
    }
  }
} finally {
  for (const slotRun of slotRuns) {
    await revokeEvalRunToken({ runId: slotRun.run.runId });
  }
  if (values.keep) {
    console.log(
      `\nkept VM ${sandbox.providerSandboxId}: e2b sandbox connect ${sandbox.providerSandboxId}`,
    );
  } else {
    await sandbox.kill();
    console.log(`\nkilled VM ${sandbox.providerSandboxId}`);
  }
}

process.exit(0);
