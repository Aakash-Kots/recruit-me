import { and, eq } from "drizzle-orm";
import { PromptScoreStatus } from "@/lib/enums/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentPrompt } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkWorkbenchPromptsFailedInput = {
  assessmentId: string;
  /** One session's pending prompts, or null for every pending prompt on the assessment. */
  agentSessionId: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only pending rows flip: a prompt scored before the failure keeps its score,
// and a retried run that finds nothing pending has nothing to undo.
/** Settle pending prompts as failed so the timeline stops saying "not yet scored". */
export async function markWorkbenchPromptsFailed({
  assessmentId,
  agentSessionId,
  database = db,
}: MarkWorkbenchPromptsFailedInput): Promise<void> {
  await database
    .update(assessmentPrompt)
    .set({ scoreStatus: PromptScoreStatus.Failed })
    .where(
      and(
        eq(assessmentPrompt.assessmentId, assessmentId),
        eq(assessmentPrompt.scoreStatus, PromptScoreStatus.Pending),
        ...(agentSessionId === null
          ? []
          : [eq(assessmentPrompt.agentSessionId, agentSessionId)]),
      ),
    );
}
