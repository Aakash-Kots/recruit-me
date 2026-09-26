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

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0;
}

function isAssistantEntry(entry: Record<string, unknown>): boolean {
  return entry.type === "assistant" || asRecord(entry.message)?.role === "assistant";
}

// Sums the usage Claude Code records per assistant message; a message without a
// usage block contributes nothing rather than failing the whole read.
function readUsage(entry: Record<string, unknown>): Usage {
  const usage = asRecord(asRecord(entry.message)?.usage) ?? asRecord(entry.usage);
  if (usage === null) return { inputTokens: 0, outputTokens: 0 };
  return {
    inputTokens:
      toCount(usage.input_tokens) +
      toCount(usage.cache_read_input_tokens) +
      toCount(usage.cache_creation_input_tokens),
    outputTokens: toCount(usage.output_tokens),
  };
}

function readCostUsd(entry: Record<string, unknown>): number {
  return typeof entry.costUSD === "number" && Number.isFinite(entry.costUSD)
    ? entry.costUSD
    : 0;
}

// Assistant text is either a plain string or an array of typed blocks; both
// shapes are flattened to the concatenated text, and anything else is ignored.
function readAssistantText(entry: Record<string, unknown>): string {
  const content = asRecord(entry.message)?.content ?? entry.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => {
      const record = asRecord(block);
      return record?.type === "text" && typeof record.text === "string"
        ? record.text
        : "";
    })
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

    const entries: Record<string, unknown>[] = [];
    for (const raw of transcript.split("\n")) {
      if (raw.trim() === "") continue;
      // A concurrent writer can leave a half-written trailing line; skip it
      // rather than discard an otherwise good turn's usage.
      try {
        const record = asRecord(JSON.parse(raw));
        if (record !== null) entries.push(record);
      } catch {
        continue;
      }
    }

    // The current turn is everything after the last user message; before the
    // first prompt there is nothing to enrich.
    const lastUserIndex = entries.findLastIndex(
      (entry) => entry.type === "user" || asRecord(entry.message)?.role === "user",
    );
    const turn = entries.slice(lastUserIndex + 1).filter(isAssistantEntry);
    if (turn.length === 0) return null;

    const usage = turn.reduce<Usage>(
      (acc, entry) => {
        const next = readUsage(entry);
        return {
          inputTokens: acc.inputTokens + next.inputTokens,
          outputTokens: acc.outputTokens + next.outputTokens,
        };
      },
      { inputTokens: 0, outputTokens: 0 },
    );
    const costUsd = turn.reduce((acc, entry) => acc + readCostUsd(entry), 0);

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
