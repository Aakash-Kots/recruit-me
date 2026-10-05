import { eq } from "drizzle-orm";
import type { StoredCaptureRowSet } from "@/lib/types/session-record";
import type { DbOrTransaction } from "@/server/db/client";
import {
  agentSession,
  agentSpan,
  agentTurn,
  captureCommit,
  codeChange,
  humanAction,
  mediaCoverage,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadScopeL1RowsInput = {
  scopeId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Takes the caller's transaction, so the rows read alongside whatever else its
// snapshot holds: a projection's events, or a record's watermarks.
/** Read every L1 row of one capture scope, one array per table. */
export async function loadScopeL1Rows({
  scopeId,
  database,
}: LoadScopeL1RowsInput): Promise<StoredCaptureRowSet> {
  const [sessions, turns, spans, codeChanges, commits, coverage, humanActions] =
    await Promise.all([
      database
        .select()
        .from(agentSession)
        .where(eq(agentSession.scopeId, scopeId)),
      database.select().from(agentTurn).where(eq(agentTurn.scopeId, scopeId)),
      database.select().from(agentSpan).where(eq(agentSpan.scopeId, scopeId)),
      database.select().from(codeChange).where(eq(codeChange.scopeId, scopeId)),
      database
        .select()
        .from(captureCommit)
        .where(eq(captureCommit.scopeId, scopeId)),
      database
        .select()
        .from(mediaCoverage)
        .where(eq(mediaCoverage.scopeId, scopeId)),
      database
        .select()
        .from(humanAction)
        .where(eq(humanAction.scopeId, scopeId)),
    ]);
  return {
    sessions,
    turns,
    spans,
    codeChanges,
    commits,
    mediaCoverage: coverage,
    humanActions,
  };
}
