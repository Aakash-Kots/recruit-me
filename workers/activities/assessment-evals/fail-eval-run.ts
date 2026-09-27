import { failEvalRun } from "@/server/services/assessment-evals/fail-eval-run";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailEvalRunActivityInput = {
  runId: string;
  attempt: number;
  error: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Settle an in-flight run as failed after its worker gave up. */
export async function executeFailEvalRunActivity({
  runId,
  attempt,
  error,
}: FailEvalRunActivityInput): Promise<void> {
  try {
    await failEvalRun({ runId, attempt, error });
  } catch (activityError) {
    throw toInngestError(activityError);
  }
}
