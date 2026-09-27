import type { AiCollaborationWindowDigestOutcome } from "@/lib/enums/assessment-evals";
import type {
  AiCollaborationSessionWatermark,
  AiCollaborationWindowBounds,
} from "@/lib/types/assessment-evals";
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
  watermark: AiCollaborationSessionWatermark;
  bounds: AiCollaborationWindowBounds;
  windowNumber: number;
  windowCount: number;
  omittedWindowCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Condense and store one window of an agent session, and say how it went. */
export async function executeDigestAiCollaborationWindowActivity(
  input: DigestAiCollaborationWindowActivityInput,
): Promise<AiCollaborationWindowDigestOutcome> {
  try {
    return await digestAiCollaborationWindow(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
