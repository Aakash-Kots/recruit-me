import type { WorkbenchPromptScoreBatchResult } from "@/lib/types/workbench";
import { scoreWorkbenchSessionPrompts } from "@/server/services/workbench/score-workbench-session-prompts";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoreWorkbenchSessionPromptsActivityInput = {
  assessmentId: string;
  agentSessionId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Score one session's pending prompts with a single judge call. */
export async function executeScoreWorkbenchSessionPromptsActivity({
  assessmentId,
  agentSessionId,
}: ScoreWorkbenchSessionPromptsActivityInput): Promise<WorkbenchPromptScoreBatchResult> {
  try {
    return await scoreWorkbenchSessionPrompts({ assessmentId, agentSessionId });
  } catch (error) {
    throw toInngestError(error);
  }
}
