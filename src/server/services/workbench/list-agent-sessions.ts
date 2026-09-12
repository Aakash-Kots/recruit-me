import { and, asc, eq, ne } from "drizzle-orm";
import { AgentSessionStatus } from "@/lib/enums/workbench";
import type { AgentSessionView } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentSession } from "@/server/db/schema";
import { toAgentSessionView } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// No userId: both callers authorize the assessment upstream — the daemon by its
// sandbox bearer token, the page loader by the workbench access gate — so this
// mirrors loadDaemonBootstrap's auth-free-by-design contract.
type ListAgentSessionsInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Every non-closed agent session of an assessment, oldest first. */
export async function listAgentSessions({
  assessmentId,
  database = dbRead,
}: ListAgentSessionsInput): Promise<AgentSessionView[]> {
  const rows = await database
    .select()
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        ne(assessmentAgentSession.status, AgentSessionStatus.Closed),
      ),
    )
    .orderBy(asc(assessmentAgentSession.createdAt));

  return rows.map(toAgentSessionView);
}
