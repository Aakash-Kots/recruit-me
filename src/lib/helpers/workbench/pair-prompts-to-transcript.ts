import type {
  PairPromptsToTranscriptInput,
  ScorableWorkbenchPrompt,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The daemon writes a prompt's transcript row and its telemetry event from the
// same call, so the streams agree unless one batch was lost. A greedy merge on
// text lines them up and steps over whichever side is missing an entry.
/** Pair pending prompt rows to their transcript ordinals, numbered in conversation order. */
export function pairPromptsToTranscript({
  prompts,
  userPromptRows,
}: PairPromptsToTranscriptInput): ScorableWorkbenchPrompt[] {
  const sortedPrompts = [...prompts].sort(
    (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime(),
  );
  const sortedRows = [...userPromptRows].sort((a, b) => a.ordinal - b.ordinal);

  const paired: ScorableWorkbenchPrompt[] = [];
  let promptIndex = 0;
  let rowIndex = 0;

  while (promptIndex < sortedPrompts.length && rowIndex < sortedRows.length) {
    const prompt = sortedPrompts[promptIndex]!;
    const row = sortedRows[rowIndex]!;

    if (prompt.text === row.text) {
      paired.push({
        promptId: prompt.promptId,
        promptNumber: paired.length + 1,
        ordinal: row.ordinal,
        text: prompt.text,
        msSincePreviousPrompt: prompt.msSincePreviousPrompt,
        msSincePreviousTurnEnd: prompt.msSincePreviousTurnEnd,
      });
      promptIndex += 1;
      rowIndex += 1;
    } else if (prompt.occurredAt.getTime() <= row.occurredAt.getTime()) {
      promptIndex += 1;
    } else {
      rowIndex += 1;
    }
  }

  return paired;
}
