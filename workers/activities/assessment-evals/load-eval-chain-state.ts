import type { EvalChainState } from "@/lib/types/assessment-evals";
import { loadEvalChainState } from "@/server/services/assessment-evals/load-eval-chain-state";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadEvalChainStateActivityInput = {
  assessmentId: string;
  headSha: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Read a submitted head's pinned evals and every run on it, for the upstream gate. */
export async function executeLoadEvalChainStateActivity({
  assessmentId,
  headSha,
}: LoadEvalChainStateActivityInput): Promise<EvalChainState> {
  try {
    return await loadEvalChainState({ assessmentId, headSha });
  } catch (error) {
    throw toInngestError(error);
  }
}
