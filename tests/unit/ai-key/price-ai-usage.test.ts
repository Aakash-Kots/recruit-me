import { describe, expect, test } from "vitest";
import { EMPTY_AI_RESPONSE_USAGE } from "@/lib/constants/ai-keys";
import { AiPricingSource } from "@/lib/enums/ai-keys";
import { findAiModelPrice } from "@/lib/helpers/ai-key/find-ai-model-price";
import { priceAiUsage } from "@/lib/helpers/ai-key/price-ai-usage";
import { resolveAiResponseCost } from "@/lib/helpers/ai-key/resolve-ai-response-cost";
import type { AiModelPrice, AiResponseUsage } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PRICE: AiModelPrice = {
  inputNanoUsd: 3000,
  outputNanoUsd: 15_000,
  cacheReadNanoUsd: 300,
  cacheWrite5mNanoUsd: 3750,
  cacheWrite1hNanoUsd: 6000,
  webSearchRequestNanoUsd: 10_000_000,
};

const PRICES: Readonly<Record<string, AiModelPrice>> = {
  "claude-haiku-4-5": PRICE,
  "gpt-5": PRICE,
};

const USAGE: AiResponseUsage = {
  tokens: {
    inputTokens: 100,
    cacheReadTokens: 1000,
    cacheWrite5mTokens: 10,
    cacheWrite1hTokens: 20,
    outputTokens: 50,
    webSearchRequests: 1,
  },
  reportedCostNanoUsd: 42,
};

// 100*3000 + 1000*300 + 10*3750 + 20*6000 + 50*15000 + 1*10_000_000
const USAGE_LIST_COST_NANO_USD = 11_507_500;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("priceAiUsage", () => {
  test("sums every token class at its own rate", () => {
    expect(
      priceAiUsage({ tokens: USAGE.tokens, price: PRICE, costMultiplier: 1 }),
    ).toBe(USAGE_LIST_COST_NANO_USD);
  });

  test("applies a surcharge and rounds up to a whole nano-USD", () => {
    expect(
      priceAiUsage({
        tokens: { ...EMPTY_AI_RESPONSE_USAGE.tokens, inputTokens: 1 },
        price: PRICE,
        costMultiplier: 1.0001,
      }),
    ).toBe(3001);
  });
});

describe("findAiModelPrice", () => {
  test("finds an exact id", () => {
    expect(findAiModelPrice({ prices: PRICES, model: "gpt-5" })).toBe(PRICE);
  });

  test("resolves compact and dashed dated snapshots to their base id", () => {
    expect(
      findAiModelPrice({ prices: PRICES, model: "claude-haiku-4-5-20251001" }),
    ).toBe(PRICE);
    expect(
      findAiModelPrice({ prices: PRICES, model: "gpt-5-2025-08-07" }),
    ).toBe(PRICE);
  });

  test("refuses an unlisted sibling of a listed id", () => {
    expect(
      findAiModelPrice({ prices: PRICES, model: "gpt-5-mini" }),
    ).toBeNull();
    expect(
      findAiModelPrice({ prices: PRICES, model: "claude-haiku-4-5-1" }),
    ).toBeNull();
  });
});

describe("resolveAiResponseCost", () => {
  test("trusts a reported cost when the provider is costed that way", () => {
    expect(
      resolveAiResponseCost({
        pricingSource: AiPricingSource.ReportedCost,
        usage: USAGE,
        price: PRICE,
        costMultiplier: 2,
      }),
    ).toBe(42);
  });

  test("falls back to the price when a reported-cost provider reports none", () => {
    expect(
      resolveAiResponseCost({
        pricingSource: AiPricingSource.ReportedCost,
        usage: { ...USAGE, reportedCostNanoUsd: null },
        price: PRICE,
        costMultiplier: 1,
      }),
    ).toBe(USAGE_LIST_COST_NANO_USD);
  });

  test("ignores a reported cost for a price-table provider", () => {
    expect(
      resolveAiResponseCost({
        pricingSource: AiPricingSource.PriceTable,
        usage: USAGE,
        price: PRICE,
        costMultiplier: 1,
      }),
    ).toBe(USAGE_LIST_COST_NANO_USD);
  });
});
