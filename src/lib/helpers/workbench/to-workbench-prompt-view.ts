import type {
  ToWorkbenchPromptViewInput,
  WorkbenchPromptView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Join a prompt event's text and counts to the gaps measured before it, for the timeline. */
export function toWorkbenchPromptView({
  sessionEventId,
  agentSessionId,
  payload,
  occurredAt,
  gaps,
}: ToWorkbenchPromptViewInput): WorkbenchPromptView {
  return {
    sessionEventId,
    agentSessionId,
    occurredAt,
    text: payload.text,
    textTruncated: payload.textTruncated,
    charCount: payload.charCount,
    wordCount: payload.wordCount,
    msSincePreviousPrompt: gaps.msSincePreviousPrompt,
    msSincePreviousTurnEnd: gaps.msSincePreviousTurnEnd,
  };
}
