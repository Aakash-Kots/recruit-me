import {
  ClaudeTranscriptBlockType,
  ClaudeTranscriptLineType,
} from "@/lib/enums/harness";
import { readClaudeTranscriptLines } from "@/lib/helpers/harness/read-claude-transcript-lines";
import type { ClaudeTranscriptAssistantEntry } from "@/lib/types/harness";
import { readTextFile } from "../runtime/read-text-file.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Read from the Claude Code transcript JSONL, which is documented unstable, so
// every field is recovered defensively and any shortfall degrades to null.
/** The token usage and intermediate replies of one turn, recovered from the transcript. */
export type TurnEnrichment = {
  inputTokens: number;
  outputTokens: number;
  /** Turn cost in nano-USD when the transcript reported it, else null. */
  reportedCostNanoUsd: number | null;
  /** Assistant messages before the final reply, in order; the final reply is the hook's own. */
  intermediateTexts: string[];
};

type Usage = {
  inputTokens: number;
  outputTokens: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NANO_USD_PER_USD = 1_000_000_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Cache reads and writes are input the model processed, so they count as input;
// a message without a usage block contributes nothing rather than failing the read.
function toTurnUsage(entry: ClaudeTranscriptAssistantEntry): Usage {
  const usage = entry.usage;
  if (usage === null) return { inputTokens: 0, outputTokens: 0 };
  return {
    inputTokens:
      usage.inputTokens + usage.cacheReadInputTokens + usage.cacheCreationInputTokens,
    outputTokens: usage.outputTokens,
  };
}

// Claude Code writes one line per content block and repeats the message's usage
// on each, so only a message's last line counts; a line without an id counts alone.
function toDistinctMessages(
  turn: readonly ClaudeTranscriptAssistantEntry[],
): ClaudeTranscriptAssistantEntry[] {
  return turn.filter(
    (entry, index) =>
      entry.messageId === null ||
      turn.findLastIndex((later) => later.messageId === entry.messageId) === index,
  );
}

function readAssistantText(entry: ClaudeTranscriptAssistantEntry): string {
  return entry.blocks
    .map((block) =>
      block.blockType === ClaudeTranscriptBlockType.Text ? block.text : "",
    )
    .join("");
}

// /////////////////////////////////////////////
/* Reader */
// /////////////////////////////////////////////

// Best-effort: a missing path, an unreadable file, or a corrupt transcript all
// return null, and the caller keeps the doc-02 shape rather than inventing usage.
/** Recover one turn's token usage and intermediate replies from the transcript JSONL. */
export async function readTurnEnrichment(
  transcriptPath: string | undefined,
): Promise<TurnEnrichment | null> {
  if (transcriptPath === undefined || transcriptPath === "") return null;
  try {
    const transcript = await readTextFile(transcriptPath);
    if (transcript === null) return null;

    const entries = readClaudeTranscriptLines({ lines: transcript.split("\n") });

    // The current turn is everything after the last user line; before the
    // first prompt there is nothing to enrich.
    const lastUserIndex = entries.findLastIndex(
      (entry) => entry.lineType === ClaudeTranscriptLineType.User,
    );
    const turn = entries
      .slice(lastUserIndex + 1)
      .filter(
        (entry): entry is ClaudeTranscriptAssistantEntry =>
          entry.lineType === ClaudeTranscriptLineType.Assistant,
      );
    if (turn.length === 0) return null;

    const messages = toDistinctMessages(turn);
    const usage = messages.reduce<Usage>(
      (acc, entry) => {
        const next = toTurnUsage(entry);
        return {
          inputTokens: acc.inputTokens + next.inputTokens,
          outputTokens: acc.outputTokens + next.outputTokens,
        };
      },
      { inputTokens: 0, outputTokens: 0 },
    );
    const costUsd = messages.reduce((acc, entry) => acc + entry.costUsd, 0);

    const intermediateTexts = turn
      .slice(0, -1)
      .map(readAssistantText)
      .filter((text) => text.trim() !== "");

    return {
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      reportedCostNanoUsd:
        costUsd > 0 ? Math.round(costUsd * NANO_USD_PER_USD) : null,
      intermediateTexts,
    };
  } catch {
    return null;
  }
}
