// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Namespaced because `08` adds file tabs to the same strip, and a session id and
// a path must never collide on one `Tabs` value.
const AGENT_SESSION_TAB_ID_PREFIX = "agent_session:";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The tab strip's id for the tab showing one agent session. */
export function toAgentSessionTabId(agentSessionId: string): string {
  return `${AGENT_SESSION_TAB_ID_PREFIX}${agentSessionId}`;
}
