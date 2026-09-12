import { and, desc, eq, lt } from "drizzle-orm";
import { WORKBENCH_TRANSCRIPT_PAGE_SIZE } from "@/lib/constants/workbench";
import { AgentSessionNotFoundError } from "@/lib/errors/workbench";
import { toAgentMessageRole } from "@/lib/helpers/workbench/to-agent-message-role";
import type { AgentTranscriptPage, AgentTranscriptRow } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentMessage } from "@/server/db/schema";
import { findAgentSessionForCandidate } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAgentTranscriptInput = {
  userId: string;
  agentSessionId: string;
  /** Null for the newest page; a value pages strictly older rows. */
  beforeOrdinal: number | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Paged newest-first on the unique (agentSessionId, ordinal) index, so the
// transcript loads backwards a page at a time and the cursor is just an ordinal.
/** One page of a candidate's agent session transcript, newest first. */
export async function loadAgentTranscript({
  userId,
  agentSessionId,
  beforeOrdinal,
  database = dbRead,
}: LoadAgentTranscriptInput): Promise<AgentTranscriptPage> {
  const session = await findAgentSessionForCandidate({
    userId,
    agentSessionId,
    database,
  });
  if (!session) throw new AgentSessionNotFoundError();

  const rows = await database
    .select({
      ordinal: assessmentAgentMessage.ordinal,
      role: assessmentAgentMessage.role,
      occurredAt: assessmentAgentMessage.occurredAt,
      payload: assessmentAgentMessage.payload,
    })
    .from(assessmentAgentMessage)
    .where(
      and(
        eq(assessmentAgentMessage.agentSessionId, agentSessionId),
        beforeOrdinal === null
          ? undefined
          : lt(assessmentAgentMessage.ordinal, beforeOrdinal),
      ),
    )
    .orderBy(desc(assessmentAgentMessage.ordinal))
    .limit(WORKBENCH_TRANSCRIPT_PAGE_SIZE);

  const entries: AgentTranscriptRow[] = rows.map((row) => ({
    ordinal: row.ordinal,
    role: toAgentMessageRole(row.role),
    occurredAt: row.occurredAt,
    entry: row.payload,
  }));

  // A full page may hide older rows, so the oldest ordinal in hand becomes the
  // next cursor; a short page has reached the start and ends the paging.
  const oldest = entries.at(-1);
  const nextBeforeOrdinal =
    entries.length === WORKBENCH_TRANSCRIPT_PAGE_SIZE && oldest
      ? oldest.ordinal
      : null;

  return { entries, nextBeforeOrdinal };
}
