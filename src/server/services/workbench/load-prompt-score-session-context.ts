import { and, asc, eq } from "drizzle-orm";
import {
  AgentTranscriptEntryKind,
  PromptScoreStatus,
} from "@/lib/enums/workbench";
import { pairPromptsToTranscript } from "@/lib/helpers/workbench/pair-prompts-to-transcript";
import { toAgentMessageRole } from "@/lib/helpers/workbench/to-agent-message-role";
import { toPromptScoreTranscriptText } from "@/lib/helpers/workbench/to-prompt-score-transcript-text";
import type {
  PromptScoreSessionContext,
  PromptSubmittedPayload,
} from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentMessage,
  assessmentAgentSession,
  roleAssessment,
  assessmentPrompt,
  assessmentSessionEvent,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadPromptScoreSessionContextInput = {
  assessmentId: string;
  agentSessionId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The prompt text is read back from the event row, which is the only holder of
// it; the prompt row carries the timing and the score. Null means the session
// has nothing left to score, which is the normal outcome of a retried run.
/** One session's pending prompts and full transcript, ready for the judge. */
export async function loadPromptScoreSessionContext({
  assessmentId,
  agentSessionId,
  database = dbRead,
}: LoadPromptScoreSessionContextInput): Promise<PromptScoreSessionContext | null> {
  const pendingRows = await database
    .select({
      promptId: assessmentPrompt.id,
      payload: assessmentSessionEvent.payload,
      occurredAt: assessmentSessionEvent.occurredAt,
      msSincePreviousPrompt: assessmentPrompt.msSincePreviousPrompt,
      msSincePreviousTurnEnd: assessmentPrompt.msSincePreviousTurnEnd,
    })
    .from(assessmentPrompt)
    .innerJoin(
      assessmentSessionEvent,
      eq(assessmentSessionEvent.id, assessmentPrompt.sessionEventId),
    )
    .where(
      and(
        eq(assessmentPrompt.assessmentId, assessmentId),
        eq(assessmentPrompt.agentSessionId, agentSessionId),
        eq(assessmentPrompt.scoreStatus, PromptScoreStatus.Pending),
      ),
    )
    .orderBy(asc(assessmentSessionEvent.occurredAt));
  if (pendingRows.length === 0) return null;

  const [session, messageRows] = await Promise.all([
    database
      .select({
        title: assessmentAgentSession.title,
        briefBody: roleAssessment.body,
      })
      .from(assessmentAgentSession)
      .innerJoin(
        assessment,
        eq(assessment.id, assessmentAgentSession.assessmentId),
      )
      .innerJoin(roleAssessment, eq(roleAssessment.id, assessment.roleAssessmentId))
      .where(eq(assessmentAgentSession.id, agentSessionId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    database
      .select({
        ordinal: assessmentAgentMessage.ordinal,
        role: assessmentAgentMessage.role,
        payload: assessmentAgentMessage.payload,
        occurredAt: assessmentAgentMessage.occurredAt,
      })
      .from(assessmentAgentMessage)
      .where(eq(assessmentAgentMessage.agentSessionId, agentSessionId))
      .orderBy(asc(assessmentAgentMessage.ordinal)),
  ]);
  if (session === null) return null;

  const prompts = pairPromptsToTranscript({
    prompts: pendingRows.map((row) => ({
      promptId: row.promptId,
      // The prompt row only exists for a prompt_submitted event, so the
      // payload is narrowed here where the column type cannot be.
      text: (row.payload as PromptSubmittedPayload).text,
      occurredAt: row.occurredAt,
      msSincePreviousPrompt: row.msSincePreviousPrompt,
      msSincePreviousTurnEnd: row.msSincePreviousTurnEnd,
    })),
    userPromptRows: messageRows.flatMap((row) =>
      row.payload.kind === AgentTranscriptEntryKind.UserPrompt
        ? [
            {
              ordinal: row.ordinal,
              text: row.payload.text,
              occurredAt: row.occurredAt,
            },
          ]
        : [],
    ),
  });

  const transcript = messageRows.flatMap((row) => {
    const text = toPromptScoreTranscriptText(row.payload);
    return text === null
      ? []
      : [{ ordinal: row.ordinal, role: toAgentMessageRole(row.role), text }];
  });

  return {
    assessmentId,
    agentSessionId,
    sessionTitle: session.title,
    briefBody: session.briefBody,
    prompts,
    transcript,
  };
}
