import { and, asc, between, eq, isNull } from "drizzle-orm";
import {
  ASSESSMENT_EVAL_AI_MAX_WINDOWS_PER_SESSION,
  ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS,
  ASSESSMENT_EVAL_AI_WINDOW_MAX_CHARS,
} from "@/lib/constants/assessment-evals";
import { ReasoningSliceDetail } from "@/lib/enums/workbench";
import { NotFoundError } from "@/lib/errors/common";
import { groupReasoningChunksIntoWindows } from "@/lib/helpers/assessment-evals/group-reasoning-chunks-into-windows";
import { buildReasoningSlice } from "@/lib/helpers/workbench/build-reasoning-slice";
import type { ReasoningWindowGroup } from "@/lib/types/assessment-evals";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentSessionEvent,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAiCollaborationSessionWindowsInput = {
  assessmentId: string;
  agentSessionId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SESSION_EVENT_COLUMNS = {
  id: assessmentSessionEvent.id,
  kind: assessmentSessionEvent.kind,
  worktreeId: assessmentSessionEvent.worktreeId,
  agentSessionId: assessmentSessionEvent.agentSessionId,
  payload: assessmentSessionEvent.payload,
  occurredAt: assessmentSessionEvent.occurredAt,
  receivedAt: assessmentSessionEvent.receivedAt,
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Diff views, terminal commands and saves carry no session id, so the ones in the
// session's worktree while it ran are read alongside it: they are how a candidate
// checks the agent's work. Rendered deterministically, so every step agrees on the windows.
/** Load one agent session's activity as full-detail windows, each with the keys it shows. */
export async function loadAiCollaborationSessionWindows({
  assessmentId,
  agentSessionId,
  database = db,
}: LoadAiCollaborationSessionWindowsInput): Promise<ReasoningWindowGroup> {
  const [session] = await database
    .select({ worktreeId: assessmentAgentSession.worktreeId })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.id, agentSessionId),
        eq(assessmentAgentSession.assessmentId, assessmentId),
      ),
    )
    .limit(1);
  if (session === undefined) {
    throw new NotFoundError(`Agent session ${agentSessionId} not found`);
  }

  const [messages, sessionEventRows] = await Promise.all([
    database
      .select({
        agentSessionId: assessmentAgentMessage.agentSessionId,
        ordinal: assessmentAgentMessage.ordinal,
        occurredAt: assessmentAgentMessage.occurredAt,
        entry: assessmentAgentMessage.payload,
      })
      .from(assessmentAgentMessage)
      .where(eq(assessmentAgentMessage.agentSessionId, agentSessionId))
      .orderBy(asc(assessmentAgentMessage.ordinal)),
    database
      .select(SESSION_EVENT_COLUMNS)
      .from(assessmentSessionEvent)
      .where(
        and(
          eq(assessmentSessionEvent.assessmentId, assessmentId),
          eq(assessmentSessionEvent.agentSessionId, agentSessionId),
        ),
      )
      .orderBy(asc(assessmentSessionEvent.occurredAt)),
  ]);

  const times = [
    ...messages.map((message) => message.occurredAt.getTime()),
    ...sessionEventRows.map((event) => event.occurredAt.getTime()),
  ];
  const worktreeEventRows =
    times.length === 0
      ? []
      : await database
          .select(SESSION_EVENT_COLUMNS)
          .from(assessmentSessionEvent)
          .where(
            and(
              eq(assessmentSessionEvent.assessmentId, assessmentId),
              eq(assessmentSessionEvent.worktreeId, session.worktreeId),
              isNull(assessmentSessionEvent.agentSessionId),
              between(
                assessmentSessionEvent.occurredAt,
                new Date(Math.min(...times)),
                new Date(Math.max(...times)),
              ),
            ),
          )
          .orderBy(asc(assessmentSessionEvent.occurredAt));

  // The one cast, as the reasoning slice makes it: ingest validated every
  // payload against the per-kind union the column type cannot narrow into.
  const events = [...sessionEventRows, ...worktreeEventRows] as unknown as ReasoningSliceEvent[];
  const slice = buildReasoningSlice({
    events,
    messages,
    commits: [],
    priorLastNodeEndedAt: null,
    chunkMaxChars: ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS,
    detail: ReasoningSliceDetail.Full,
  });

  return groupReasoningChunksIntoWindows({
    chunks: slice.chunks,
    windowMaxChars: ASSESSMENT_EVAL_AI_WINDOW_MAX_CHARS,
    maxWindows: ASSESSMENT_EVAL_AI_MAX_WINDOWS_PER_SESSION,
  });
}
