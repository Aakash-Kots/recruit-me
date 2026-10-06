import { eq } from "drizzle-orm";
import { MODEL_CODE_REVIEW } from "@/lib/constants/models";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import type { EvalRunProvenance } from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadEvalRunProvenanceInput = {
  runId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The model proxy stamps what served each call onto the running row; a review
// that never reached the model falls back to the model it asked for.
/** The model and upstream provider a run's agent review actually used, and the attempt's pinned criteria and task type. */
export async function readEvalRunProvenance({
  runId,
  database = db,
}: ReadEvalRunProvenanceInput): Promise<EvalRunProvenance> {
  const [row] = await database
    .select({
      modelId: assessmentEvalRun.modelId,
      providerSlug: assessmentEvalRun.providerSlug,
      successCriteria: assessment.successCriteria,
      codeTaskType: assessment.codeTaskType,
    })
    .from(assessmentEvalRun)
    .innerJoin(assessment, eq(assessment.id, assessmentEvalRun.assessmentId))
    .where(eq(assessmentEvalRun.id, runId))
    .limit(1);

  return {
    modelId: row?.modelId ?? MODEL_CODE_REVIEW,
    providerSlug: row?.providerSlug ?? null,
    successCriteria: row?.successCriteria ?? null,
    codeTaskType: toCodeTaskType(row?.codeTaskType ?? null),
  };
}
