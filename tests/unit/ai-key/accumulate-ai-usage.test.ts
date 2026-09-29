import { describe, expect, test } from "vitest";
import { EMPTY_AI_RESPONSE_USAGE } from "@/lib/constants/ai-keys";
import { AiUsageFormat } from "@/lib/enums/ai-keys";
import { accumulateAiUsage } from "@/lib/helpers/ai-key/accumulate-ai-usage";
import type { AiResponseUsage } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Fold a recorded stream of parsed events the way the proxy does. */
function foldEvents(format: AiUsageFormat, events: unknown[]): AiResponseUsage {
  return events.reduce<AiResponseUsage>(
    (usage, event) => accumulateAiUsage({ format, usage, event }),
    EMPTY_AI_RESPONSE_USAGE,
  );
}

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ANTHROPIC_STREAM = [
  {
    type: "message_start",
    message: {
      usage: {
        input_tokens: 120,
        cache_read_input_tokens: 3000,
        cache_creation_input_tokens: 500,
        cache_creation: {
          ephemeral_5m_input_tokens: 200,
          ephemeral_1h_input_tokens: 300,
        },
        output_tokens: 1,
      },
    },
  },
  { type: "content_block_delta", delta: { text: "hi" } },
  { type: "message_delta", usage: { output_tokens: 450 } },
  { type: "message_stop" },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("accumulateAiUsage", () => {
  describe("Anthropic messages", () => {
    test("keeps message_start input and takes the cumulative output from message_delta", () => {
      expect(
        foldEvents(AiUsageFormat.AnthropicMessages, ANTHROPIC_STREAM),
      ).toEqual({
        tokens: {
          inputTokens: 120,
          cacheReadTokens: 3000,
          cacheWrite5mTokens: 200,
          cacheWrite1hTokens: 300,
          outputTokens: 450,
          webSearchRequests: 0,
        },
        reportedCostNanoUsd: null,
      });
    });

    test("bills an unsplit cache write at the 5-minute rate", () => {
      const usage = foldEvents(AiUsageFormat.AnthropicMessages, [
        {
          type: "message_start",
          message: {
            usage: { input_tokens: 10, cache_creation_input_tokens: 800 },
          },
        },
      ]);
      expect(usage.tokens).toMatchObject({
        cacheWrite5mTokens: 800,
        cacheWrite1hTokens: 0,
      });
    });

    test("keeps what was read when a stream is cut off before message_delta", () => {
      const usage = foldEvents(
        AiUsageFormat.AnthropicMessages,
        ANTHROPIC_STREAM.slice(0, 2),
      );
      expect(usage.tokens).toMatchObject({ inputTokens: 120, outputTokens: 1 });
    });

    test("reads a non-streamed message body and its web searches", () => {
      const usage = foldEvents(AiUsageFormat.AnthropicMessages, [
        {
          type: "message",
          usage: {
            input_tokens: 40,
            output_tokens: 60,
            server_tool_use: { web_search_requests: 2 },
          },
        },
      ]);
      expect(usage.tokens).toMatchObject({
        inputTokens: 40,
        outputTokens: 60,
        webSearchRequests: 2,
      });
    });

    test("reads OpenRouter's reported cost off an Anthropic-shaped response", () => {
      const usage = foldEvents(AiUsageFormat.AnthropicMessages, [
        { type: "message_delta", usage: { output_tokens: 5, cost: 0.0025 } },
      ]);
      expect(usage.reportedCostNanoUsd).toBe(2_500_000);
    });
  });

  describe("OpenAI responses", () => {
    test("splits cached input out of the terminal event's usage", () => {
      const usage = foldEvents(AiUsageFormat.OpenAiResponses, [
        { type: "response.output_text.delta", delta: "hi" },
        {
          type: "response.completed",
          response: {
            usage: {
              input_tokens: 1000,
              input_tokens_details: { cached_tokens: 400 },
              output_tokens: 250,
            },
          },
        },
      ]);
      expect(usage.tokens).toMatchObject({
        inputTokens: 600,
        cacheReadTokens: 400,
        outputTokens: 250,
      });
    });

    test("reads a non-streamed response body", () => {
      const usage = foldEvents(AiUsageFormat.OpenAiResponses, [
        { usage: { input_tokens: 30, output_tokens: 20 } },
      ]);
      expect(usage.tokens).toMatchObject({ inputTokens: 30, outputTokens: 20 });
    });

    test("reports nothing for a stream cut off before completion", () => {
      expect(
        foldEvents(AiUsageFormat.OpenAiResponses, [
          { type: "response.output_text.delta", delta: "hi" },
        ]),
      ).toEqual(EMPTY_AI_RESPONSE_USAGE);
    });
  });

  describe("OpenAI chat completions", () => {
    test("reads the final usage chunk and OpenRouter's cost", () => {
      const usage = foldEvents(AiUsageFormat.OpenAiChatCompletions, [
        { choices: [{ delta: { content: "hi" } }], usage: null },
        {
          choices: [],
          usage: {
            prompt_tokens: 500,
            prompt_tokens_details: { cached_tokens: 100 },
            completion_tokens: 80,
            cost: 0.01,
          },
        },
      ]);
      expect(usage).toEqual({
        tokens: {
          ...EMPTY_AI_RESPONSE_USAGE.tokens,
          inputTokens: 400,
          cacheReadTokens: 100,
          outputTokens: 80,
        },
        reportedCostNanoUsd: 10_000_000,
      });
    });
  });

  describe("Gemini generateContent", () => {
    test("takes the running totals of the last chunk and bills thinking as output", () => {
      const usage = foldEvents(AiUsageFormat.GeminiGenerateContent, [
        { usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 10 } },
        {
          usageMetadata: {
            promptTokenCount: 900,
            cachedContentTokenCount: 300,
            candidatesTokenCount: 120,
            thoughtsTokenCount: 80,
          },
        },
      ]);
      expect(usage.tokens).toMatchObject({
        inputTokens: 600,
        cacheReadTokens: 300,
        outputTokens: 200,
      });
    });
  });
});
