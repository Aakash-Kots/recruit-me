import { and, asc, count, eq } from "drizzle-orm";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { selectAiCollaborationSessions } from "@/lib/helpers/assessment-evals/select-ai-collaboration-sessions";
import type { AiCollaborationSessionList } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentSession, assessmentSessionEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAiCollaborationSessionsInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Prompts are counted from the captured prompt_submitted events, which every
// instrumented environment emits, rather than from any derived prompt table.
/** List an assessment's agent sessions with their prompt counts, capped to the ones worth digesting. */
export async function listAiCollaborationSessions({
  assessmentId,
  database = db,
}: ListAiCollaborationSessionsInput): Promise<AiCollaborationSessionList> {
  const rows = await database
    .select({
      agentSessionId: assessmentAgentSession.id,
      createdAt: assessmentAgentSession.createdAt,
      promptCount: count(assessmentSessionEvent.id),
    })
    .from(assessmentAgentSession)
    .leftJoin(
      assessmentSessionEvent,
      and(
        eq(assessmentSessionEvent.agentSessionId, assessmentAgentSession.id),
        eq(assessmentSessionEvent.kind, AssessmentSessionEventKind.PromptSubmitted),
      ),
    )
    .where(eq(assessmentAgentSession.assessmentId, assessmentId))
    .groupBy(assessmentAgentSession.id, assessmentAgentSession.createdAt)
    .orderBy(asc(assessmentAgentSession.createdAt));

  return selectAiCollaborationSessions(rows);
}
