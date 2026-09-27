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

// Only the keys cross the step boundary; each window's step re-renders its text.
/** List the windows one agent session is digested in, by key, with the count dropped past the cap. */
export async function executeListAiCollaborationWindowsActivity({
  assessmentId,
  agentSessionId,
}: ListAiCollaborationWindowsActivityInput): Promise<AiCollaborationWindowList> {
  try {
    const { windows, omittedWindowCount } = await loadAiCollaborationSessionWindows({
      assessmentId,
      agentSessionId,
    });
    return { windowKeys: windows.map((window) => window.key), omittedWindowCount };
  } catch (error) {
    throw toInngestError(error);
  }
}
