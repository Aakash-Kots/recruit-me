import { and, eq, sql } from "drizzle-orm";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { LlmCallStage } from "@/lib/enums/ai";
import type { OpenRouterUsage } from "@/lib/types/ai";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordEvalRunModelUsageInput = {
  runId: string;
  attempt: number;
  modelId: string;
  providerSlug: string | null;
  usage: OpenRouterUsage;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// llm_usage has no run column, so the run row is the only place that can say
// which model and provider actually served an agent's review.
/** Ledger one proxied model call and add its cost to the running attempt's total. */
export async function recordEvalRunModelUsage({
  runId,
  attempt,
  modelId,
  providerSlug,
  usage,
  database = db,
}: RecordEvalRunModelUsageInput): Promise<void> {
  await recordLlmUsage({
    stage: LlmCallStage.AssessmentEval,
    modelId,
    providerSlug,
    ...usage,
  });

  await database
    .update(assessmentEvalRun)
    .set({
      costNanoUsd: sql`${assessmentEvalRun.costNanoUsd} + ${usage.costNanoUsd ?? 0}`,
      modelId,
      providerSlug,
    })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.attempt, attempt),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
      ),
    );
}
