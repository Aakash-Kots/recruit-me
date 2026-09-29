import { AiPricingSource } from "@/lib/enums/ai-keys";
import { priceAiUsage } from "@/lib/helpers/ai-key/price-ai-usage";
import type { AiModelPrice, AiResponseUsage } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveAiResponseCostInput = {
  pricingSource: AiPricingSource;
  usage: AiResponseUsage;
  price: AiModelPrice;
  costMultiplier: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A provider's reported cost already includes any surcharge, so the multiplier
// applies only when the tokens are priced here.
/** What one proxied response cost in nano-USD: the reported cost when trusted, else our pricing. */
export function resolveAiResponseCost({
  pricingSource,
  usage,
  price,
  costMultiplier,
}: ResolveAiResponseCostInput): number {
  if (
    pricingSource === AiPricingSource.ReportedCost &&
    usage.reportedCostNanoUsd !== null
  ) {
    return usage.reportedCostNanoUsd;
  }
  return priceAiUsage({ tokens: usage.tokens, price, costMultiplier });
}
