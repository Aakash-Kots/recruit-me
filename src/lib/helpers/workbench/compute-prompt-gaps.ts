import type { ComputePromptGapsInput, PromptGaps } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The latest time strictly before the target, or null when nothing precedes it. */
function latestBefore(target: Date, candidates: readonly Date[]): Date | null {
  return candidates.reduce<Date | null>((latest, candidate) => {
    if (candidate.getTime() >= target.getTime()) return latest;
    if (latest === null || candidate.getTime() > latest.getTime()) {
      return candidate;
    }
    return latest;
  }, null);
}

/** How long the candidate waited before this prompt, measured against its own session. */
export function computePromptGaps({
  promptOccurredAt,
  promptOccurredAts,
  turnCompletedAts,
}: ComputePromptGapsInput): PromptGaps {
  const previousPrompt = latestBefore(promptOccurredAt, promptOccurredAts);
  const previousTurnEnd = latestBefore(promptOccurredAt, turnCompletedAts);

  return {
    msSincePreviousPrompt:
      previousPrompt === null
        ? null
        : promptOccurredAt.getTime() - previousPrompt.getTime(),
    msSincePreviousTurnEnd:
      previousTurnEnd === null
        ? null
        : promptOccurredAt.getTime() - previousTurnEnd.getTime(),
  };
}
