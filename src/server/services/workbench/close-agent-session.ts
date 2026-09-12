import { eq } from "drizzle-orm";
import { AgentSessionStatus } from "@/lib/enums/workbench";
import { AgentSessionNotFoundError } from "@/lib/errors/workbench";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import type { AgentSessionView } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentSession } from "@/server/db/schema";
import {
  findAgentSessionForCandidate,
  toAgentSessionView,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CloseAgentSessionInput = {
  userId: string;
  agentSessionId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Closed is terminal, so a re-close is idempotent: the row keeps its first
// closedAt and the same view comes back rather than an error.
/** Retire a candidate's agent session, stamping when it closed. */
export async function closeAgentSession({
  userId,
  agentSessionId,
  database = db,
}: CloseAgentSessionInput): Promise<AgentSessionView> {
  const session = await findAgentSessionForCandidate({
    userId,
    agentSessionId,
    database,
  });
  if (!session) throw new AgentSessionNotFoundError();

  if (toAgentSessionStatus(session.status) === AgentSessionStatus.Closed) {
    return toAgentSessionView(session);
  }

  const [closed] = await database
    .update(assessmentAgentSession)
    .set({ status: AgentSessionStatus.Closed, closedAt: new Date() })
    .where(eq(assessmentAgentSession.id, agentSessionId))
    .returning();
  if (!closed) throw new AgentSessionNotFoundError();

  return toAgentSessionView(closed);
}
