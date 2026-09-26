import type {
  CreatedEvalRuns,
  EvalOrchestrationContext,
} from "@/lib/types/assessment-evals";
import { createEvalRuns } from "@/server/services/assessment-evals/create-eval-runs";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateEvalRunsActivityInput = {
  context: EvalOrchestrationContext;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Create one run per pinned, shipped eval for a submission, settling the ineligible ones at birth. */
export async function executeCreateEvalRunsActivity({
  context,
}: CreateEvalRunsActivityInput): Promise<CreatedEvalRuns> {
  try {
    return await createEvalRuns({ context });
  } catch (error) {
    throw toInngestError(error);
  }
}
