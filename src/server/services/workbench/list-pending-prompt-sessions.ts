import { and, eq, min } from "drizzle-orm";
import { PromptScoreStatus } from "@/lib/enums/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentPrompt } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingPromptSessionsInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The agent sessions with prompts still to score, oldest session first. */
export async function listPendingPromptSessions({
  assessmentId,
  database = dbRead,
}: ListPendingPromptSessionsInput): Promise<string[]> {
  const firstCreatedAt = min(assessmentPrompt.createdAt);
  const rows = await database
    .select({ agentSessionId: assessmentPrompt.agentSessionId })
    .from(assessmentPrompt)
    .where(
      and(
        eq(assessmentPrompt.assessmentId, assessmentId),
        eq(assessmentPrompt.scoreStatus, PromptScoreStatus.Pending),
      ),
    )
    .groupBy(assessmentPrompt.agentSessionId)
    .orderBy(firstCreatedAt);

  return rows.map((row) => row.agentSessionId);
}
