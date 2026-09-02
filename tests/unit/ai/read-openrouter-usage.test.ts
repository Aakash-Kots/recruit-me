import { describe, expect, test } from "vitest";
import { readOpenRouterUsage } from "@/lib/helpers/ai/read-openrouter-usage";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readOpenRouterUsage", () => {
  test("a full OpenRouter usage block is read whole", () => {
    const usage = readOpenRouterUsage({
      prompt_tokens: 20_000,
      completion_tokens: 8_000,
      cost: 0.204,
      prompt_tokens_details: {
        cached_tokens: 16_000,
        cache_write_tokens: 4_000,
      },
    });

    expect(usage).toEqual({
      promptTokens: 20_000,
      completionTokens: 8_000,
      cachedPromptTokens: 16_000,
      cacheWriteTokens: 4_000,
      costNanoUsd: 204_000_000,
    });
  });

  test("a bare OpenAI-shaped usage still yields its token counts", () => {
    const usage = readOpenRouterUsage({
      prompt_tokens: 4_000,
      completion_tokens: 2_000,
    });

    expect(usage.promptTokens).toBe(4_000);
    expect(usage.completionTokens).toBe(2_000);
    expect(usage.costNanoUsd).toBeNull();
    expect(usage.cacheWriteTokens).toBeNull();
  });

  // The distinction the whole nullable design rests on, and the one a refactor
  // is most likely to collapse: a reported miss is not a missing report.
  test("a reported zero cost is zero, not absent", () => {
    expect(readOpenRouterUsage({ cost: 0 }).costNanoUsd).toBe(0);
    expect(readOpenRouterUsage({}).costNanoUsd).toBeNull();
  });

  test("a reported cache miss is zero, not absent", () => {
    const reported = readOpenRouterUsage({
      prompt_tokens_details: { cached_tokens: 0 },
    });
    expect(reported.cachedPromptTokens).toBe(0);

    const unreported = readOpenRouterUsage({ prompt_tokens_details: {} });
    expect(unreported.cachedPromptTokens).toBeNull();
  });

  test("undefined usage reads as zero tokens and no accounting", () => {
    expect(readOpenRouterUsage(undefined)).toEqual({
      promptTokens: 0,
      completionTokens: 0,
      cachedPromptTokens: null,
      cacheWriteTokens: null,
      costNanoUsd: null,
    });
  });

  test("a non-finite cost never becomes NaN", () => {
    expect(readOpenRouterUsage({ cost: "0.20" }).costNanoUsd).toBeNull();
    expect(readOpenRouterUsage({ cost: Number.NaN }).costNanoUsd).toBeNull();
    expect(readOpenRouterUsage({ cost: Infinity }).costNanoUsd).toBeNull();
  });

  test("a detail block that is not an object is ignored rather than thrown on", () => {
    const usage = readOpenRouterUsage({
      prompt_tokens: 100,
      prompt_tokens_details: "unexpected",
    });

    expect(usage.promptTokens).toBe(100);
    expect(usage.cachedPromptTokens).toBeNull();
  });

  test("a sub-cent cost survives the nano-USD conversion", () => {
    expect(readOpenRouterUsage({ cost: 0.0000001 }).costNanoUsd).toBe(100);
  });
});
