import type {
  AiCollaborationSessionCounts,
  AiCollaborationSessionOutcome,
  EvalJudgement,
} from "@/lib/types/assessment-evals";
import { judgeAiCollaboration } from "@/server/services/assessment-evals/judge-ai-collaboration";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeAiCollaborationActivityInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  sessions: AiCollaborationSessionOutcome[];
  sessionCounts: AiCollaborationSessionCounts;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Judge how a candidate worked with AI, every claim cited to a line of a stored session digest. */
export async function executeJudgeAiCollaborationActivity(
  input: JudgeAiCollaborationActivityInput,
): Promise<EvalJudgement> {
  try {
    return await judgeAiCollaboration(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
