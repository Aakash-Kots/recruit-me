import { OPENAI_MODEL_PRICES } from "@/lib/constants/ai-key-prices";
import { AiPricingSource, AiUsageFormat } from "@/lib/enums/ai-keys";
import { withStreamUsageReporting } from "@/lib/helpers/ai-key/with-stream-usage-reporting";
import type { AiProviderAdapter } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OPENAI_ORIGIN = "https://api.openai.com";

const OPENAI_CHAT_COMPLETIONS_PATH = "/v1/chat/completions";

// Priority processing is billed at roughly twice standard; rounding up keeps a
// budget from running late.
const OPENAI_PRIORITY_TIER_MULTIPLIER = 2;

// OpenAI's own error type names, so SDKs map the status to the right exception.
const OPENAI_ERROR_TYPES: Readonly<Record<number, string>> = {
  400: "invalid_request_error",
  401: "invalid_api_key",
  402: "insufficient_quota",
  403: "permission_denied",
  404: "not_found",
  413: "invalid_request_error",
  429: "rate_limit_exceeded",
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Forwards the Responses and Chat Completions APIs, as Codex CLI and the OpenAI SDKs call them. */
export const openAiAdapter: AiProviderAdapter = {
  origin: OPENAI_ORIGIN,
  pricingSource: AiPricingSource.PriceTable,
  prices: OPENAI_MODEL_PRICES,
  routes: [
    {
      pattern: /^\/v1\/responses$/,
      usageFormat: AiUsageFormat.OpenAiResponses,
    },
    {
      pattern: /^\/v1\/chat\/completions$/,
      usageFormat: AiUsageFormat.OpenAiChatCompletions,
    },
    { pattern: /^\/v1\/responses\/input_tokens$/, usageFormat: null },
  ],
  forwardedHeaders: ["accept", "content-type", "user-agent", "openai-beta"],
  buildAuthHeaders: (apiKey) => ({ authorization: `Bearer ${apiKey}` }),
  readModel: ({ body }) => (typeof body.model === "string" ? body.model : null),
  prepareBody: ({ path, body }) =>
    path === OPENAI_CHAT_COMPLETIONS_PATH
      ? withStreamUsageReporting(body)
      : { ...body },
  readCostMultiplier: ({ body }) =>
    body.service_tier === "priority" ? OPENAI_PRIORITY_TIER_MULTIPLIER : 1,
  formatError: ({ status, message }) => ({
    error: {
      message,
      type: OPENAI_ERROR_TYPES[status] ?? "api_error",
      code: OPENAI_ERROR_TYPES[status] ?? null,
      param: null,
    },
  }),
  buildVerificationRequest: (apiKey) => ({
    url: `${OPENAI_ORIGIN}/v1/models`,
    headers: { authorization: `Bearer ${apiKey}` },
  }),
};
