import { OPENROUTER_NANO_USD_PER_CREDIT } from "@/lib/constants/openrouter";
import { AiUsageFormat } from "@/lib/enums/ai-keys";
import { readOpenRouterUsage } from "@/lib/helpers/ai/read-openrouter-usage";
import {
  readFiniteNumber,
  readRecord,
  readString,
} from "@/lib/helpers/common/read-unknown-field";
import type { AiResponseUsage, AiTokenUsage } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AccumulateAiUsageInput = {
  format: AiUsageFormat;
  usage: AiResponseUsage;
  /** One parsed SSE `data` payload, or a whole non-streamed JSON body. */
  event: unknown;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** OpenRouter's `usage.cost` in nano-USD, or the previous value when absent. */
function readReportedCost(
  block: unknown,
  previous: number | null,
): number | null {
  const cost = readFiniteNumber(block, "cost");
  return cost === null
    ? previous
    : Math.round(cost * OPENROUTER_NANO_USD_PER_CREDIT);
}

// Every usage field Anthropic sends is cumulative for the message, and later
// events may omit fields, so each one present overwrites and each absent keeps.
function accumulateAnthropicUsage(
  usage: AiResponseUsage,
  event: unknown,
): AiResponseUsage {
  const type = readString(event, "type");
  const block =
    type === "message_start"
      ? readRecord(readRecord(event, "message"), "usage")
      : type === "message_delta" || type === "message"
        ? readRecord(event, "usage")
        : null;
  if (block === null) return usage;

  const cacheCreation = readRecord(block, "cache_creation");
  const cacheWrite5m = readFiniteNumber(
    cacheCreation,
    "ephemeral_5m_input_tokens",
  );
  const cacheWrite1h = readFiniteNumber(
    cacheCreation,
    "ephemeral_1h_input_tokens",
  );
  // Without the split breakdown, every write is billed at the 5-minute rate.
  const cacheWriteTotal = readFiniteNumber(
    block,
    "cache_creation_input_tokens",
  );
  const hasSplit = cacheWrite5m !== null || cacheWrite1h !== null;
  const previous = usage.tokens;

  const tokens: AiTokenUsage = {
    inputTokens:
      readFiniteNumber(block, "input_tokens") ?? previous.inputTokens,
    cacheReadTokens:
      readFiniteNumber(block, "cache_read_input_tokens") ??
      previous.cacheReadTokens,
    cacheWrite5mTokens: hasSplit
      ? (cacheWrite5m ?? 0)
      : cacheWriteTotal === null
        ? previous.cacheWrite5mTokens
        : Math.max(cacheWriteTotal - previous.cacheWrite1hTokens, 0),
    cacheWrite1hTokens: hasSplit
      ? (cacheWrite1h ?? 0)
      : previous.cacheWrite1hTokens,
    outputTokens:
      readFiniteNumber(block, "output_tokens") ?? previous.outputTokens,
    webSearchRequests:
      readFiniteNumber(
        readRecord(block, "server_tool_use"),
        "web_search_requests",
      ) ?? previous.webSearchRequests,
  };

  return {
    tokens,
    reportedCostNanoUsd: readReportedCost(block, usage.reportedCostNanoUsd),
  };
}

// Streamed, usage arrives once on the terminal `response.*` event; unstreamed,
// the body is the response itself. Input tokens include the cached ones.
function accumulateOpenAiResponsesUsage(
  usage: AiResponseUsage,
  event: unknown,
): AiResponseUsage {
  const nested = readRecord(event, "response");
  const block = readRecord(nested ?? event, "usage");
  if (block === null) return usage;

  const inputTokens = readFiniteNumber(block, "input_tokens") ?? 0;
  const cachedTokens =
    readFiniteNumber(
      readRecord(block, "input_tokens_details"),
      "cached_tokens",
    ) ?? 0;

  return {
    tokens: {
      ...usage.tokens,
      inputTokens: Math.max(inputTokens - cachedTokens, 0),
      cacheReadTokens: cachedTokens,
      outputTokens: readFiniteNumber(block, "output_tokens") ?? 0,
    },
    reportedCostNanoUsd: readReportedCost(block, usage.reportedCostNanoUsd),
  };
}

// Only the final chunk carries usage, and only when `include_usage` was asked
// for; prompt tokens include the cached ones.
function accumulateOpenAiChatUsage(
  usage: AiResponseUsage,
  event: unknown,
): AiResponseUsage {
  const block = readRecord(event, "usage");
  if (block === null) return usage;

  const read = readOpenRouterUsage(block);
  const cachedTokens = read.cachedPromptTokens ?? 0;

  return {
    tokens: {
      ...usage.tokens,
      inputTokens: Math.max(read.promptTokens - cachedTokens, 0),
      cacheReadTokens: cachedTokens,
      outputTokens: read.completionTokens,
    },
    reportedCostNanoUsd: read.costNanoUsd ?? usage.reportedCostNanoUsd,
  };
}

// Each streamed chunk repeats the running totals. Thinking tokens are billed as
// output but reported apart from the candidates count.
function accumulateGeminiUsage(
  usage: AiResponseUsage,
  event: unknown,
): AiResponseUsage {
  const block = readRecord(event, "usageMetadata");
  if (block === null) return usage;

  const promptTokens =
    (readFiniteNumber(block, "promptTokenCount") ?? 0) +
    (readFiniteNumber(block, "toolUsePromptTokenCount") ?? 0);
  const cachedTokens = readFiniteNumber(block, "cachedContentTokenCount") ?? 0;

  return {
    tokens: {
      ...usage.tokens,
      inputTokens: Math.max(promptTokens - cachedTokens, 0),
      cacheReadTokens: cachedTokens,
      outputTokens:
        (readFiniteNumber(block, "candidatesTokenCount") ?? 0) +
        (readFiniteNumber(block, "thoughtsTokenCount") ?? 0),
    },
    reportedCostNanoUsd: usage.reportedCostNanoUsd,
  };
}

/** Fold one response event into the usage read so far, by the route's response shape. */
export function accumulateAiUsage({
  format,
  usage,
  event,
}: AccumulateAiUsageInput): AiResponseUsage {
  switch (format) {
    case AiUsageFormat.AnthropicMessages:
      return accumulateAnthropicUsage(usage, event);
    case AiUsageFormat.OpenAiResponses:
      return accumulateOpenAiResponsesUsage(usage, event);
    case AiUsageFormat.OpenAiChatCompletions:
      return accumulateOpenAiChatUsage(usage, event);
    case AiUsageFormat.GeminiGenerateContent:
      return accumulateGeminiUsage(usage, event);
  }
}
