import { and, eq } from "drizzle-orm";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { EvalJudgement } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreEvalRunResultInput = {
  runId: string;
  attempt: number;
  judgement: EvalJudgement;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A citation_failed judgement stores no level and no dimensions: a verdict whose
// evidence never checked out is not shown as a verdict.
/** Write a judgement onto the running run it belongs to. */
export async function storeEvalRunResult({
  runId,
  attempt,
  judgement,
  database = db,
}: StoreEvalRunResultInput): Promise<void> {
  const provenance = {
    status: judgement.status,
    promptVersion: judgement.promptVersion,
    modelId: judgement.modelId,
    providerSlug: judgement.providerSlug,
    codeTaskType: judgement.codeProfile?.codeTaskType ?? null,
    profileVersion: judgement.codeProfile?.profileVersion ?? null,
    completedAt: new Date(),
  };

  await database
    .update(assessmentEvalRun)
    .set(
      judgement.status === AssessmentEvalRunStatus.Completed
        ? {
            ...provenance,
            level: judgement.level,
            summary: judgement.summary,
            dimensions: judgement.dimensions,
            strengths: judgement.strengths,
            concerns: judgement.concerns,
            issues: judgement.issues ?? null,
            criteria: judgement.criteria ?? null,
            coverage: judgement.coverage ?? null,
            narrativePromptVersion: judgement.narrativePromptVersion ?? null,
            recordingPromptVersion: judgement.recordingPromptVersion ?? null,
          }
        : { ...provenance, error: judgement.error },
    )
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
        eq(assessmentEvalRun.attempt, attempt),
      ),
    );
}
