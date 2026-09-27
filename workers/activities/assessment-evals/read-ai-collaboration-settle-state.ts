import type { AiCollaborationSettleState } from "@/lib/types/assessment-evals";
import { readAiCollaborationSettleState } from "@/server/services/assessment-evals/read-ai-collaboration-settle-state";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadAiCollaborationSettleStateActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Read when an assessment's late telemetry settles and whether its final reasoning run has finished. */
export async function executeReadAiCollaborationSettleStateActivity({
  assessmentId,
}: ReadAiCollaborationSettleStateActivityInput): Promise<AiCollaborationSettleState> {
  try {
    return await readAiCollaborationSettleState({ assessmentId });
  } catch (error) {
    throw toInngestError(error);
  }
}
