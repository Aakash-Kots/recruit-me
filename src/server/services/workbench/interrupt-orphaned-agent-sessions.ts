import { and, eq, max, ne } from "drizzle-orm";
import {
  AgentMessageRole,
  AgentSessionStatus,
  AgentSystemNoteKind,
  AgentTranscriptEntryKind,
} from "@/lib/enums/workbench";
import type { AgentTranscriptEntry } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessmentAgentMessage,
  assessmentAgentSession,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// No default database: the caller always composes this into its own transaction
// so the note and the status move land with the sandbox row they answer to.
type InterruptOrphanedAgentSessionsInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The note is appended at max(ordinal)+1 so the daemon's next /bootstrap counts
// it in nextOrdinal and never reuses an ordinal the browser has already seen.
/** Interrupt every live session of an assessment whose sandbox is being replaced. */
export async function interruptOrphanedAgentSessions({
  assessmentId,
  database,
}: InterruptOrphanedAgentSessionsInput): Promise<void> {
  const rows = await database
    .select({
      id: assessmentAgentSession.id,
      maxOrdinal: max(assessmentAgentMessage.ordinal),
    })
    .from(assessmentAgentSession)
    .leftJoin(
      assessmentAgentMessage,
      eq(assessmentAgentMessage.agentSessionId, assessmentAgentSession.id),
    )
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        ne(assessmentAgentSession.status, AgentSessionStatus.Closed),
      ),
    )
    .groupBy(assessmentAgentSession.id);

  if (rows.length === 0) return;

  const occurredAt = new Date();
  const note: AgentTranscriptEntry = {
    kind: AgentTranscriptEntryKind.SystemNote,
    note: AgentSystemNoteKind.SandboxRecreated,
  };

  await database.insert(assessmentAgentMessage).values(
    rows.map((row) => ({
      agentSessionId: row.id,
      ordinal: (row.maxOrdinal ?? -1) + 1,
      role: AgentMessageRole.System,
      payload: note,
      occurredAt,
    })),
  );

  await database
    .update(assessmentAgentSession)
    .set({ status: AgentSessionStatus.Interrupted, providerSessionId: null })
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        ne(assessmentAgentSession.status, AgentSessionStatus.Closed),
      ),
    );
}
