import { EventSourceParserStream } from "eventsource-parser/stream";
import { ANTHROPIC_MODEL_PRICES } from "@/lib/constants/ai-key-prices";
import { EMPTY_AI_RESPONSE_USAGE } from "@/lib/constants/ai-keys";
import { LlmProvider } from "@/lib/enums/ai";
import { AiUsageFormat } from "@/lib/enums/ai-keys";
import { accumulateAiUsage } from "@/lib/helpers/ai-key/accumulate-ai-usage";
import { findAiModelPrice } from "@/lib/helpers/ai-key/find-ai-model-price";
import { priceAiUsage } from "@/lib/helpers/ai-key/price-ai-usage";
import {
  readRecord,
  readString,
} from "@/lib/helpers/common/read-unknown-field";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type { AiResponseUsage } from "@/lib/types/ai-keys";
import { recordEvalRunModelUsage } from "@/server/services/assessment-evals/record-eval-run-model-usage";
import type {
  MeterProxiedStreamInput,
  RecordProxiedCompletionInput,
} from "../../types/eval-model-proxy";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parse one JSON payload, or nothing when it isn't JSON. */
function parsePayload(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

// A stream opens with `message_start`; an unstreamed body is the message itself.
// After a server-side fallback this names the model that actually served the call.
/** The model a Messages API payload says served the call, or null when it names none. */
function readServingModel(event: unknown): string | null {
  return readString(event, "type") === "message_start"
    ? readString(readRecord(event, "message"), "model")
    : readString(event, "model");
}

// A stream aborted before its usage arrived is still recorded, as zeros, so it
// shows up in the ledger. An unpriced serving model is billed at the requested
// one's rate rather than going free against the run's cap.
/** Bill one forwarded message to its run, from the payloads Anthropic returned. */
export async function recordProxiedCompletion({
  evalRun,
  requestedModel,
  payloads,
}: RecordProxiedCompletionInput): Promise<void> {
  const events = payloads.map(parsePayload);
  const { tokens } = events.reduce<AiResponseUsage>(
    (usage, event) =>
      accumulateAiUsage({
        format: AiUsageFormat.AnthropicMessages,
        usage,
        event,
      }),
    EMPTY_AI_RESPONSE_USAGE,
  );
  const modelId =
    events.map(readServingModel).find((model) => model !== null) ??
    requestedModel;
  const price =
    findAiModelPrice({ prices: ANTHROPIC_MODEL_PRICES, model: modelId }) ??
    findAiModelPrice({ prices: ANTHROPIC_MODEL_PRICES, model: requestedModel });
  const cacheWriteTokens =
    tokens.cacheWrite5mTokens + tokens.cacheWrite1hTokens;
  const usage: OpenRouterUsage = {
    promptTokens:
      tokens.inputTokens + tokens.cacheReadTokens + cacheWriteTokens,
    completionTokens: tokens.outputTokens,
    cachedPromptTokens: tokens.cacheReadTokens,
    cacheWriteTokens,
    costNanoUsd:
      price === null
        ? null
        : priceAiUsage({ tokens, price, costMultiplier: 1 }),
  };

  await recordEvalRunModelUsage({
    runId: evalRun.runId,
    attempt: evalRun.attempt,
    modelId,
    providerSlug: LlmProvider.Anthropic,
    usage,
  });
}

// A client that hangs up mid-stream aborts the upstream fetch, which errors this
// branch; whatever arrived is still billed, so the call is never lost.
/** Drain the metering half of a teed SSE stream, then bill the message once. */
export async function meterProxiedStream({
  stream,
  ...attribution
}: MeterProxiedStreamInput): Promise<void> {
  const reader = stream
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
    .getReader();
  const payloads: string[] = [];

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      payloads.push(value.data);
    }
  } catch (error) {
    console.warn(
      `[eval-model-proxy] stream for run ${attribution.evalRun.runId} ended early:`,
      error,
    );
  }

  await recordProxiedCompletion({ ...attribution, payloads });
}
