import type { AiCollaborationSessionList } from "@/lib/types/assessment-evals";
import { listAiCollaborationSessions } from "@/server/services/assessment-evals/list-ai-collaboration-sessions";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAiCollaborationSessionsActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** List the agent sessions an AI-collaboration run digests, with the counts of those it does not. */
export async function executeListAiCollaborationSessionsActivity({
  assessmentId,
}: ListAiCollaborationSessionsActivityInput): Promise<AiCollaborationSessionList> {
  try {
    return await listAiCollaborationSessions({ assessmentId });
  } catch (error) {
    throw toInngestError(error);
  }
}
