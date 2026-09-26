import type { EvalOrchestrationContext } from "@/lib/types/assessment-evals";
import { loadEvalOrchestrationContext } from "@/server/services/assessment-evals/load-eval-orchestration-context";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadEvalOrchestrationContextActivityInput = {
  assessmentId: string;
  headSha: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Read what the orchestrator needs to create one submission's eval runs. */
export async function executeLoadEvalOrchestrationContextActivity({
  assessmentId,
  headSha,
}: LoadEvalOrchestrationContextActivityInput): Promise<EvalOrchestrationContext> {
  try {
    return await loadEvalOrchestrationContext({ assessmentId, headSha });
  } catch (error) {
    throw toInngestError(error);
  }
}
