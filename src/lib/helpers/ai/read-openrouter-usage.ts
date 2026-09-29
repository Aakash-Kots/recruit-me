import { OPENROUTER_NANO_USD_PER_CREDIT } from "@/lib/constants/openrouter";
import {
  readFiniteNumber,
  readRecord,
} from "@/lib/helpers/common/read-unknown-field";
import type { OpenRouterUsage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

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
    costNanoUsd:
      cost === null ? null : Math.round(cost * OPENROUTER_NANO_USD_PER_CREDIT),
  };
}
