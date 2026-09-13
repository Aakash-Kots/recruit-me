import { and, eq } from "drizzle-orm";
import { AgentSessionNotFoundError } from "@/lib/errors/workbench";
import type { AgentTranscriptPage } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentSession } from "@/server/db/schema";
import {
  findWorkbenchAssessmentForOrganization,
  loadAgentTranscriptPage,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadBusinessAgentTranscriptInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  agentSessionId: string;
  /** Null for the newest page; a value pages strictly older rows. */
  beforeOrdinal: number | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The session must hang off the assessment the business reached: a session id
// guessed from another assessment reads as missing, never as someone else's.
/** One page of an assessment's agent session transcript for its workspace, newest first. */
export async function loadBusinessAgentTranscript({
  organizationId,
  actorUserId,
  assessmentId,
  agentSessionId,
  beforeOrdinal,
  database = dbRead,
}: LoadBusinessAgentTranscriptInput): Promise<AgentTranscriptPage> {
  await findWorkbenchAssessmentForOrganization({
    organizationId,
    actorUserId,
    assessmentId,
    database,
  });

  const [session] = await database
    .select({ id: assessmentAgentSession.id })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.id, agentSessionId),
        eq(assessmentAgentSession.assessmentId, assessmentId),
      ),
    )
    .limit(1);
  if (!session) throw new AgentSessionNotFoundError();

  return loadAgentTranscriptPage({ agentSessionId, beforeOrdinal, database });
}
