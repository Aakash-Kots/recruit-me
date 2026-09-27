import { digestAiCollaborationWindow } from "@/server/services/assessment-evals/digest-ai-collaboration-window";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DigestAiCollaborationWindowActivityInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  agentSessionId: string;
  windowKey: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Condense and store one window of an agent session; false when nothing in it could be cited. */
export async function executeDigestAiCollaborationWindowActivity(
  input: DigestAiCollaborationWindowActivityInput,
): Promise<boolean> {
  try {
    return await digestAiCollaborationWindow(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
