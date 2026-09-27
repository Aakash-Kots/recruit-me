import type { AiCollaborationWindowList } from "@/lib/types/assessment-evals";
import { loadAiCollaborationSessionWindows } from "@/server/services/assessment-evals/load-ai-collaboration-session-windows";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAiCollaborationWindowsActivityInput = {
  assessmentId: string;
  agentSessionId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Only bounds cross the step boundary; each window's step reads and renders its own rows.
/** List one agent session's windows as bounds under a watermark, with the count dropped past the cap. */
export async function executeListAiCollaborationWindowsActivity({
  assessmentId,
  agentSessionId,
}: ListAiCollaborationWindowsActivityInput): Promise<AiCollaborationWindowList> {
  try {
    const { watermark, bounds, omittedWindowCount } = await loadAiCollaborationSessionWindows({
      assessmentId,
      agentSessionId,
    });
    return { watermark, windows: bounds, omittedWindowCount };
  } catch (error) {
    throw toInngestError(error);
  }
}
