import type { AiModelPrice, AiTokenUsage } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PriceAiUsageInput = {
  tokens: AiTokenUsage;
  price: AiModelPrice;
  /** A request-level surcharge such as a fast or priority tier; 1 for none. */
  costMultiplier: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The cost of one response's usage in whole nano-USD, rounded up. */
export function priceAiUsage({
  tokens,
  price,
  costMultiplier,
}: PriceAiUsageInput): number {
  const listCost =
    tokens.inputTokens * price.inputNanoUsd +
    tokens.cacheReadTokens * price.cacheReadNanoUsd +
    tokens.cacheWrite5mTokens * price.cacheWrite5mNanoUsd +
    tokens.cacheWrite1hTokens * price.cacheWrite1hNanoUsd +
    tokens.outputTokens * price.outputNanoUsd +
    tokens.webSearchRequests * price.webSearchRequestNanoUsd;

  return Math.ceil(listCost * costMultiplier);
}
