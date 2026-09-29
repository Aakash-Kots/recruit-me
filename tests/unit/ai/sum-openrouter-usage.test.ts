import { describe, expect, test } from "vitest";
import { sumOpenRouterUsage } from "@/lib/helpers/ai/sum-openrouter-usage";
import type { OpenRouterUsage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FULL: OpenRouterUsage = {
  promptTokens: 1_000,
  completionTokens: 200,
  cachedPromptTokens: 400,
  cacheWriteTokens: 100,
  costNanoUsd: 5_000_000,
};

const BARE: OpenRouterUsage = {
  promptTokens: 300,
  completionTokens: 50,
  cachedPromptTokens: null,
  cacheWriteTokens: null,
  costNanoUsd: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sumOpenRouterUsage", () => {
  test("is null when there were no calls", () => {
    expect(sumOpenRouterUsage([])).toBeNull();
  });

  test("sums every field across calls that reported them all", () => {
    expect(sumOpenRouterUsage([FULL, FULL])).toEqual({
      promptTokens: 2_000,
      completionTokens: 400,
      cachedPromptTokens: 800,
      cacheWriteTokens: 200,
      costNanoUsd: 10_000_000,
    });
  });

  test("a field only some calls reported sums what was reported", () => {
    expect(sumOpenRouterUsage([BARE, FULL, BARE])).toEqual({
      promptTokens: 1_600,
      completionTokens: 300,
      cachedPromptTokens: 400,
      cacheWriteTokens: 100,
      costNanoUsd: 5_000_000,
    });
  });

  test("a field no call reported stays null", () => {
    expect(sumOpenRouterUsage([BARE, BARE])).toEqual({
      promptTokens: 600,
      completionTokens: 100,
      cachedPromptTokens: null,
      cacheWriteTokens: null,
      costNanoUsd: null,
    });
  });

  test("a reported zero is summed, not treated as missing", () => {
    expect(
      sumOpenRouterUsage([BARE, { ...BARE, costNanoUsd: 0 }])?.costNanoUsd,
    ).toBe(0);
  });
});
