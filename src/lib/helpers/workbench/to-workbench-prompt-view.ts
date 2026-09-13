import { PromptScoreStatus } from "@/lib/enums/workbench";
import type {
  PromptSubmittedPayload,
  ToWorkbenchPromptViewInput,
  WorkbenchPromptView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read a stored score status back as the enum, treating drift as still pending. */
function toPromptScoreStatus(value: string): PromptScoreStatus {
  return (
    Object.values(PromptScoreStatus).find((entry) => entry === value) ??
    PromptScoreStatus.Pending
  );
}

// The score fields are surfaced only once the row says scored, so a stale
// value left by a race can never render beside a "failed" or "pending" chip.
/** Join a prompt row to its event's text and timing for the timeline. */
export function toWorkbenchPromptView({
  prompt,
  payload,
  occurredAt,
}: ToWorkbenchPromptViewInput): WorkbenchPromptView {
  const scoreStatus = toPromptScoreStatus(prompt.scoreStatus);
  const isScored = scoreStatus === PromptScoreStatus.Scored;
  const text: PromptSubmittedPayload = payload;

  return {
    id: prompt.id,
    sessionEventId: prompt.sessionEventId,
    agentSessionId: prompt.agentSessionId,
    occurredAt,
    text: text.text,
    textTruncated: text.textTruncated,
    charCount: prompt.charCount,
    wordCount: prompt.wordCount,
    msSincePreviousPrompt: prompt.msSincePreviousPrompt,
    msSincePreviousTurnEnd: prompt.msSincePreviousTurnEnd,
    scoreStatus,
    qualityScore: isScored ? prompt.qualityScore : null,
    qualityDimensions: isScored ? prompt.qualityDimensions : null,
    qualityRationale: isScored ? prompt.qualityRationale : null,
  };
}
