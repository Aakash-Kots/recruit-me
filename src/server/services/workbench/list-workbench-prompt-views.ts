import { and, asc, eq, isNotNull } from "drizzle-orm";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { computePromptGaps } from "@/lib/helpers/workbench/compute-prompt-gaps";
import { groupPromptTimingBySession } from "@/lib/helpers/workbench/group-prompt-timing-by-session";
import { toWorkbenchPromptView } from "@/lib/helpers/workbench/to-workbench-prompt-view";
import type {
  PromptSubmittedPayload,
  WorkbenchPromptView,
} from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentSessionEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListWorkbenchPromptViewsInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// No audience gate: a candidate view must go through loadWorkbenchDisclosure.
// Gaps are measured at read time, so a late-arriving earlier event still counts.
/** An assessment's prompts, oldest first, read from their events with the gaps before each. */
export async function listWorkbenchPromptViews({
  assessmentId,
  database = dbRead,
}: ListWorkbenchPromptViewsInput): Promise<WorkbenchPromptView[]> {
  const [promptRows, turnEndRows] = await Promise.all([
    database
      .select({
        id: assessmentSessionEvent.id,
        agentSessionId: assessmentSessionEvent.agentSessionId,
        payload: assessmentSessionEvent.payload,
        occurredAt: assessmentSessionEvent.occurredAt,
      })
      .from(assessmentSessionEvent)
      .where(
        and(
          eq(assessmentSessionEvent.assessmentId, assessmentId),
          eq(
            assessmentSessionEvent.kind,
            AssessmentSessionEventKind.PromptSubmitted,
          ),
          isNotNull(assessmentSessionEvent.agentSessionId),
        ),
      )
      .orderBy(
        asc(assessmentSessionEvent.occurredAt),
        asc(assessmentSessionEvent.id),
      ),
    database
      .select({
        agentSessionId: assessmentSessionEvent.agentSessionId,
        occurredAt: assessmentSessionEvent.occurredAt,
      })
      .from(assessmentSessionEvent)
      .where(
        and(
          eq(assessmentSessionEvent.assessmentId, assessmentId),
          eq(
            assessmentSessionEvent.kind,
            AssessmentSessionEventKind.AgentTurnCompleted,
          ),
        ),
      ),
  ]);

  const timingBySession = groupPromptTimingBySession([
    ...promptRows.map((row) => ({
      agentSessionId: row.agentSessionId,
      isPrompt: true,
      occurredAt: row.occurredAt,
    })),
    ...turnEndRows.map((row) => ({ ...row, isPrompt: false })),
  ]);

  return promptRows.flatMap((row) => {
    if (row.agentSessionId === null) return [];
    const timing = timingBySession.get(row.agentSessionId) ?? {
      promptOccurredAts: [],
      turnCompletedAts: [],
    };
    return [
      toWorkbenchPromptView({
        sessionEventId: row.id,
        agentSessionId: row.agentSessionId,
        // The kind filter above narrows the row; the column type cannot.
        payload: row.payload as PromptSubmittedPayload,
        occurredAt: row.occurredAt,
        gaps: computePromptGaps({
          promptOccurredAt: row.occurredAt,
          ...timing,
        }),
      }),
    ];
  });
}
