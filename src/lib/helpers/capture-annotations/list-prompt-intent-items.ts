import { AgentTurnOutcome } from "@/lib/enums/capture";
import type { PromptIntentItemRef } from "@/lib/types/capture-annotations";
import type { SessionRecord } from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A blocked prompt never reached the agent: it is not labelled, and the next
// prompt answers the reply before it.
/** Every prompt of a record the agent saw, in record order, with the reply each answers. */
export function listPromptIntentItems(
  record: SessionRecord,
): PromptIntentItemRef[] {
  const labelledTurns = record.turns.filter(
    ({ outcome }) => outcome !== AgentTurnOutcome.Blocked,
  );
  const inSessionOrder = labelledTurns.toSorted(
    (left, right) =>
      left.sessionId.localeCompare(right.sessionId) ||
      left.ordinal - right.ordinal,
  );
  const previousReplyByTurnId = new Map(
    inSessionOrder.map((turn, index) => {
      const previous = inSessionOrder[index - 1];
      return [
        turn.id,
        previous?.sessionId === turn.sessionId
          ? previous.finalReplySha256
          : null,
      ];
    }),
  );
  return labelledTurns.map(({ id, promptSha256 }) => ({
    turnId: id,
    promptSha256,
    previousReplySha256: previousReplyByTurnId.get(id) ?? null,
  }));
}
