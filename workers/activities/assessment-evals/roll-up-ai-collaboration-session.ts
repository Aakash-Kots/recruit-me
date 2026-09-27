import { rollUpAiCollaborationSession } from "@/server/services/assessment-evals/roll-up-ai-collaboration-session";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RollUpAiCollaborationSessionActivityInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  agentSessionId: string;
  totalWindowCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Merge and store one agent session's window digests as its session digest; false when none could be kept. */
export async function executeRollUpAiCollaborationSessionActivity(
  input: RollUpAiCollaborationSessionActivityInput,
): Promise<boolean> {
  try {
    return await rollUpAiCollaborationSession(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
