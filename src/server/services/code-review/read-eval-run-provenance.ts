import { eq } from "drizzle-orm";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import type { EvalRunProvenance } from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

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
/** The model and upstream provider a run's agent review actually used. */
export async function readEvalRunProvenance({
  runId,
  database = db,
}: ReadEvalRunProvenanceInput): Promise<EvalRunProvenance> {
  const [row] = await database
    .select({
      modelId: assessmentEvalRun.modelId,
      providerSlug: assessmentEvalRun.providerSlug,
    })
    .from(assessmentEvalRun)
    .where(eq(assessmentEvalRun.id, runId))
    .limit(1);

  return {
    modelId: row?.modelId ?? MODEL_ASSESSMENT_EVAL,
    providerSlug: row?.providerSlug ?? null,
  };
}
