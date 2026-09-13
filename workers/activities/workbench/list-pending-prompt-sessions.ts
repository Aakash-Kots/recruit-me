import { listPendingPromptSessions } from "@/server/services/workbench/list-pending-prompt-sessions";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingPromptSessionsActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** The agent sessions of one assessment that still have prompts to score. */
export async function executeListPendingPromptSessionsActivity({
  assessmentId,
}: ListPendingPromptSessionsActivityInput): Promise<string[]> {
  try {
    return await listPendingPromptSessions({ assessmentId });
  } catch (error) {
    throw toInngestError(error);
  }
}
