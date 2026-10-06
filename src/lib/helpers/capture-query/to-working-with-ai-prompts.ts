import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import { AgentTurnOutcome } from "@/lib/enums/capture";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import type {
  ToWorkingWithAiPromptsInput,
  WorkingWithAiPrompt,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The latest time strictly before the target, or null when nothing precedes it. */
function latestBefore(
  target: number,
  candidates: readonly (Date | null)[],
): number | null {
  return candidates.reduce<number | null>((latest, candidate) => {
    const time = candidate?.getTime() ?? null;
    if (time === null || time >= target) return latest;
    return latest === null || time > latest ? time : latest;
  }, null);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Gaps are measured within each session, since a gap across sessions is the
// candidate starting fresh, not thinking. A blocked prompt never reached the agent.
/** A record's prompts oldest first, each with its text and how long the candidate waited before it. */
export function toWorkingWithAiPrompts({
  turns,
  bodies,
}: ToWorkingWithAiPromptsInput): WorkingWithAiPrompt[] {
  const promptTurns = turns
    .filter(({ outcome }) => outcome !== AgentTurnOutcome.Blocked)
    .toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    );
  const turnsBySession = Map.groupBy(promptTurns, ({ sessionId }) => sessionId);

  return promptTurns.map((turn) => {
    const sessionTurns = turnsBySession.get(turn.sessionId) ?? [];
    const startedMs = turn.startedAt.getTime();
    const previousPromptMs = latestBefore(
      startedMs,
      sessionTurns.map(({ startedAt }) => startedAt),
    );
    const previousTurnEndMs = latestBefore(
      startedMs,
      sessionTurns.map(({ endedAt }) => endedAt),
    );
    const text = bodies.get(turn.promptSha256) ?? "";
    const trimmed = text.trim();
    return {
      turnKey: toCaptureKey({
        kind: CaptureEvidenceKeyKind.Event,
        id: turn.id,
      }),
      startedAt: turn.startedAt,
      text,
      textTruncated: turn.promptTruncated,
      charCount: turn.promptChars,
      wordCount: trimmed === "" ? 0 : trimmed.split(/\s+/).length,
      msSincePreviousPrompt:
        previousPromptMs === null ? null : startedMs - previousPromptMs,
      msSincePreviousTurnEnd:
        previousTurnEndMs === null ? null : startedMs - previousTurnEndMs,
    };
  });
}
