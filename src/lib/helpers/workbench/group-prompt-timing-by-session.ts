import type {
  PromptTimingBySession,
  PromptTimingEvent,
  SessionPromptTiming,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Group prompt and turn-end times by agent session so each prompt reads only its own. */
export function groupPromptTimingBySession(
  events: readonly PromptTimingEvent[],
): PromptTimingBySession {
  return events.reduce<Map<string, SessionPromptTiming>>((bySession, event) => {
    if (event.agentSessionId === null) return bySession;
    const existing = bySession.get(event.agentSessionId) ?? {
      promptOccurredAts: [],
      turnCompletedAts: [],
    };
    const next = event.isPrompt
      ? {
          ...existing,
          promptOccurredAts: [...existing.promptOccurredAts, event.occurredAt],
        }
      : {
          ...existing,
          turnCompletedAts: [...existing.turnCompletedAts, event.occurredAt],
        };
    return new Map(bySession).set(event.agentSessionId, next);
  }, new Map());
}
