import type { EvalJudgement } from "@/lib/types/assessment-evals";
import { judgeObservedWorkflow } from "@/server/services/assessment-evals/judge-observed-workflow";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeObservedWorkflowActivityInput = {
  runId: string;
  assessmentId: string;
  listedWindowCount: number;
  omittedWindowCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Judge how a candidate worked from the run's stored recording observations, every claim cited to one. */
export async function executeJudgeObservedWorkflowActivity(
  input: JudgeObservedWorkflowActivityInput,
): Promise<EvalJudgement> {
  try {
    return await judgeObservedWorkflow(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
