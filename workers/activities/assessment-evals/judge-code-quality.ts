import type { EvalJudgement } from "@/lib/types/assessment-evals";
import { judgeCodeQuality } from "@/server/services/assessment-evals/judge-code-quality";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeCodeQualityActivityInput = {
  assessmentId: string;
  headSha: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Judge a submission's diff for code quality, every claim cited to the lines it rests on. */
export async function executeJudgeCodeQualityActivity({
  assessmentId,
  headSha,
}: JudgeCodeQualityActivityInput): Promise<EvalJudgement> {
  try {
    return await judgeCodeQuality({ assessmentId, headSha });
  } catch (error) {
    throw toInngestError(error);
  }
}
