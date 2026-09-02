import type { LlmUsageRecord } from "@/lib/types/ai";
import { db } from "@/server/db/client";
import { llmUsage } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Ledger */
// /////////////////////////////////////////////

// Awaited rather than fired and forgotten, because a floating promise in a Bun
// worker can be killed before it flushes. Swallowed rather than thrown, because
// a ledger is an observation: a call that fails because recording it failed is
// strictly worse than an unrecorded call.
/** Append one vendor call to the usage ledger, never failing the call it measures. */
export async function recordLlmUsage(input: LlmUsageRecord): Promise<void> {
  try {
    await db.insert(llmUsage).values({
      stage: input.stage,
      modelId: input.modelId,
      providerSlug: input.providerSlug,
      promptTokens: input.promptTokens,
      completionTokens: input.completionTokens,
      cachedPromptTokens: input.cachedPromptTokens,
      cacheWriteTokens: input.cacheWriteTokens,
      costNanoUsd: input.costNanoUsd,
    });
  } catch {
    return;
  }
}
