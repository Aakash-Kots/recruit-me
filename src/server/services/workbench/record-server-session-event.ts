import { SessionEventSource } from "@/lib/enums/workbench";
import type { ServerSessionEventFact } from "@/lib/types/workbench";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentSessionEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordServerSessionEventInput = {
  assessmentId: string;
  sandboxId: string;
  event: ServerSessionEventFact;
  /** The transaction that made the fact true; the event commits or rolls back with it. */
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// None of the edge rules apply: the server is its own clock and authority.
// Idempotent only because callers write it beside a guarded update that moved.
/** Record a sandbox transition the server itself just made. */
export async function recordServerSessionEvent({
  assessmentId,
  sandboxId,
  event,
  database,
}: RecordServerSessionEventInput): Promise<void> {
  const now = new Date();

  await database.insert(assessmentSessionEvent).values({
    assessmentId,
    sandboxId,
    worktreeId: null,
    agentSessionId: null,
    kind: event.kind,
    source: SessionEventSource.Server,
    payload: event.payload,
    clientEventId: crypto.randomUUID(),
    occurredAt: now,
    receivedAt: now,
  });
}
