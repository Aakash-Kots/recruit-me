// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToAgentMessageIdInput = {
  agentSessionId: string;
  ordinal: number;
};

type ToPendingAgentMessageIdInput = {
  agentSessionId: string;
  /** The `requestId` of the `prompt` frame; `prompt_accepted` carries it back. */
  requestId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Derived rather than generated: a reducer that reached for randomness would
// give a replayed frame a new id and render the same message twice.
/** The stable id of the message at one ordinal of one session. */
export function toAgentMessageId({
  agentSessionId,
  ordinal,
}: ToAgentMessageIdInput): string {
  return `${agentSessionId}:${ordinal}`;
}

// The `pending:` segment is what keeps it out of the ordinal space: no accepted
// message can collide with it, and the rekey replaces it outright.
/** The id a prompt carries between being sent and being assigned an ordinal. */
export function toPendingAgentMessageId({
  agentSessionId,
  requestId,
}: ToPendingAgentMessageIdInput): string {
  return `${agentSessionId}:pending:${requestId}`;
}
