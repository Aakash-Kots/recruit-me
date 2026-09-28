import { describe, expect, test } from "vitest";
import { readOpenRouterCompletionUsage } from "@/lib/helpers/ai/read-openrouter-completion-usage";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const MODEL = "deepseek/deepseek-v4-pro-0813";

const CONTENT_CHUNK = JSON.stringify({
  model: MODEL,
  provider: "DeepInfra",
  choices: [{ delta: { content: "hi" } }],
});

const USAGE_CHUNK = JSON.stringify({
  model: MODEL,
  provider: "DeepInfra",
  choices: [],
  usage: {
    prompt_tokens: 1200,
    completion_tokens: 80,
    prompt_tokens_details: { cached_tokens: 1000 },
    cost: 0.0025,
  },
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readOpenRouterCompletionUsage", () => {
  test("reads usage from the last chunk that carries it", () => {
    const read = readOpenRouterCompletionUsage([CONTENT_CHUNK, USAGE_CHUNK, "[DONE]"]);

    expect(read.usage).toEqual({
      promptTokens: 1200,
      completionTokens: 80,
      cachedPromptTokens: 1000,
      cacheWriteTokens: null,
      costNanoUsd: 2_500_000,
    });
  });

  test("skips the done sentinel and unparsable payloads", () => {
    const read = readOpenRouterCompletionUsage(["[DONE]", "{not json", "42", USAGE_CHUNK]);

    expect(read.modelId).toBe(MODEL);
    expect(read.usage.promptTokens).toBe(1200);
  });

  test("a stream cut off before its usage chunk reads as zeros with a null cost", () => {
    const read = readOpenRouterCompletionUsage([CONTENT_CHUNK]);

    expect(read.usage).toEqual({
      promptTokens: 0,
      completionTokens: 0,
      cachedPromptTokens: null,
      cacheWriteTokens: null,
      costNanoUsd: null,
    });
  });

  test("takes the last non-empty model and provider any chunk named", () => {
    const read = readOpenRouterCompletionUsage([
      JSON.stringify({ model: "first/model", provider: "First" }),
      JSON.stringify({ model: "", provider: "Second" }),
      JSON.stringify({ choices: [] }),
    ]);

    expect(read.modelId).toBe("first/model");
    expect(read.providerSlug).toBe("Second");
  });

  test("reads a plain response as a single payload", () => {
    const read = readOpenRouterCompletionUsage([USAGE_CHUNK]);

    expect(read.providerSlug).toBe("DeepInfra");
    expect(read.usage.costNanoUsd).toBe(2_500_000);
  });

  test("nothing at all reads as no model, no provider and zero usage", () => {
    const read = readOpenRouterCompletionUsage([]);

    expect(read.modelId).toBeNull();
    expect(read.providerSlug).toBeNull();
    expect(read.usage.promptTokens).toBe(0);
  });
});
