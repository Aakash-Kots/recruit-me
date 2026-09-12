// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Postgres mints real session ids, so nothing the server ever returns can start
// with this: the prefix is what tells a tab it has no channel to attach to yet.
const PENDING_AGENT_SESSION_ID_PREFIX = "pending:";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The placeholder id a session carries between the "+" click and the create answer. */
export function toPendingAgentSessionId(index: number): string {
  return `${PENDING_AGENT_SESSION_ID_PREFIX}${index}`;
}

/** Whether a session id is still a local placeholder rather than a persisted row. */
export function isPendingAgentSessionId(agentSessionId: string): boolean {
  return agentSessionId.startsWith(PENDING_AGENT_SESSION_ID_PREFIX);
}
