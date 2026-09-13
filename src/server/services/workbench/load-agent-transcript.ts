import { AgentSessionNotFoundError } from "@/lib/errors/workbench";
import type { AgentTranscriptPage } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  findAgentSessionForCandidate,
  loadAgentTranscriptPage,
} from "@/server/services/workbench/helpers";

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

  return loadAgentTranscriptPage({ agentSessionId, beforeOrdinal, database });
}
