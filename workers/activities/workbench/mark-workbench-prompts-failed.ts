import { markWorkbenchPromptsFailed } from "@/server/services/workbench/mark-workbench-prompts-failed";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkWorkbenchPromptsFailedActivityInput = {
  assessmentId: string;
  /** One session, or null for every pending prompt on the assessment. */
  agentSessionId: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Settle pending prompts as failed once scoring has given up on them. */
export async function executeMarkWorkbenchPromptsFailedActivity({
  assessmentId,
  agentSessionId,
}: MarkWorkbenchPromptsFailedActivityInput): Promise<void> {
  try {
    await markWorkbenchPromptsFailed({ assessmentId, agentSessionId });
  } catch (error) {
    throw toInngestError(error);
  }
}
