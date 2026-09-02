import type { OpenRouterUsage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// OpenRouter bills in credits, one credit to the dollar. Stored as nano-USD
// because a float cannot be summed as money.
const NANO_USD_PER_CREDIT = 1_000_000_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read a numeric field off an unknown record, or nothing when it is unusable. */
function readFiniteNumber(source: unknown, key: string): number | null {
  if (source === null || typeof source !== "object") return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Read a nested object off an unknown record, for the detail blocks. */
function readRecord(source: unknown, key: string): unknown {
  if (source === null || typeof source !== "object") return null;
  return (source as Record<string, unknown>)[key] ?? null;
}

// Read defensively rather than through the SDK's CompletionUsage: `cost`,
// `cost_details` and `cache_write_tokens` are OpenRouter extensions the OpenAI
// types do not model, so a cast would assert a shape nothing guarantees.
/** Read OpenRouter's usage block, including the fields the OpenAI SDK does not type. */
export function readOpenRouterUsage(usage: unknown): OpenRouterUsage {
  const promptDetails = readRecord(usage, "prompt_tokens_details");
  const cost = readFiniteNumber(usage, "cost");

  return {
    promptTokens: readFiniteNumber(usage, "prompt_tokens") ?? 0,
    completionTokens: readFiniteNumber(usage, "completion_tokens") ?? 0,
    cachedPromptTokens: readFiniteNumber(promptDetails, "cached_tokens"),
    cacheWriteTokens: readFiniteNumber(promptDetails, "cache_write_tokens"),
    costNanoUsd: cost === null ? null : Math.round(cost * NANO_USD_PER_CREDIT),
  };
}
