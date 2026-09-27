import type { EvalJudgement } from "@/lib/types/assessment-evals";
import { judgeEngineeringProcess } from "@/server/services/assessment-evals/judge-engineering-process";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeEngineeringProcessActivityInput = {
  assessmentId: string;
  submissionShas: string[];
  totalCommitCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Judge how a submission's work was run, every claim cited to a commit, pull request or milestone. */
export async function executeJudgeEngineeringProcessActivity({
  assessmentId,
  submissionShas,
  totalCommitCount,
}: JudgeEngineeringProcessActivityInput): Promise<EvalJudgement> {
  try {
    return await judgeEngineeringProcess({
      assessmentId,
      submissionShas,
      totalCommitCount,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
