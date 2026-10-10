import type { SettledEvalEligibility } from "@/lib/types/assessment-evals";
import { settleEvalRun } from "@/server/services/assessment-evals/settle-eval-run";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettleEvalRunActivityInput = SettledEvalEligibility & {
  runId: string;
  attempt: number;
  promptVersion: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Settle a running run that turned out to have nothing to judge. */
export async function executeSettleEvalRunActivity({
  runId,
  attempt,
  status,
  reason,
  promptVersion,
}: SettleEvalRunActivityInput): Promise<void> {
  try {
    await settleEvalRun({ runId, attempt, status, reason, promptVersion });
  } catch (error) {
    throw toInngestError(error);
  }
}
