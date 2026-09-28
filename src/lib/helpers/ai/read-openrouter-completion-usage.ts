import { readOpenRouterUsage } from "@/lib/helpers/ai/read-openrouter-usage";
import type { OpenRouterCompletionUsage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The payload OpenAI-compatible streams end with; it carries no JSON. */
const STREAM_DONE_SENTINEL = "[DONE]";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parse one JSON payload into a record, or nothing when it isn't one. */
function parseCompletionPayload(data: string): Record<string, unknown> | null {
  if (data.trim() === STREAM_DONE_SENTINEL) return null;
  try {
    const parsed: unknown = JSON.parse(data);
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** The last non-empty string the payloads carried under one key. */
function readLastString(
  chunks: readonly Record<string, unknown>[],
  key: string,
): string | null {
  for (const chunk of chunks.toReversed()) {
    const value = chunk[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return null;
}

// A stream aborted before its final chunk carries no usage block; the call is
// still returned as zeros with a null cost, so it shows up in the ledger.
/** Read the serving model, provider and usage out of a streamed completion's SSE payloads. */
export function readOpenRouterCompletionUsage(
  events: readonly string[],
): OpenRouterCompletionUsage {
  const chunks = events
    .map(parseCompletionPayload)
    .filter((chunk) => chunk !== null);
  const usageChunk = chunks.findLast(
    (chunk) => chunk.usage !== null && typeof chunk.usage === "object",
  );

  return {
    modelId: readLastString(chunks, "model"),
    providerSlug: readLastString(chunks, "provider"),
    usage: readOpenRouterUsage(usageChunk?.usage ?? null),
  };
}
