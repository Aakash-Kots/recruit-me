import { AiPricingSource, AiUsageFormat } from "@/lib/enums/ai-keys";
import { withStreamUsageReporting } from "@/lib/helpers/ai-key/with-stream-usage-reporting";
import type { AiProviderAdapter } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OPENROUTER_ORIGIN = "https://openrouter.ai";

const OPENROUTER_CHAT_COMPLETIONS_PATH = "/api/v1/chat/completions";
const OPENROUTER_RESPONSES_PATH = "/api/v1/responses";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// OpenRouter reports each response's cost, so any model it serves is allowed
// and nothing is priced here unless a route leaves the cost out.
/** Forwards OpenRouter's OpenAI-compatible and Anthropic-compatible APIs. */
export const openRouterAdapter: AiProviderAdapter = {
  origin: OPENROUTER_ORIGIN,
  pricingSource: AiPricingSource.ReportedCost,
  prices: {},
  routes: [
    {
      pattern: /^\/api\/v1\/chat\/completions$/,
      usageFormat: AiUsageFormat.OpenAiChatCompletions,
    },
    {
      pattern: /^\/api\/v1\/responses$/,
      usageFormat: AiUsageFormat.OpenAiResponses,
    },
    {
      pattern: /^\/api\/v1\/messages$/,
      usageFormat: AiUsageFormat.AnthropicMessages,
    },
  ],
  forwardedHeaders: [
    "accept",
    "content-type",
    "user-agent",
    "anthropic-version",
    "anthropic-beta",
    "http-referer",
    "x-title",
  ],
  buildAuthHeaders: (apiKey) => ({ authorization: `Bearer ${apiKey}` }),
  readModel: ({ body }) => (typeof body.model === "string" ? body.model : null),
  // `usage.include` asks OpenRouter to put the cost on the response it bills.
  prepareBody: ({ path, body }) =>
    path === OPENROUTER_CHAT_COMPLETIONS_PATH ||
    path === OPENROUTER_RESPONSES_PATH
      ? { ...withStreamUsageReporting(body), usage: { include: true } }
      : { ...body },
  readCostMultiplier: () => 1,
  formatError: ({ status, message }) => ({ error: { code: status, message } }),
  buildVerificationRequest: (apiKey) => ({
    url: `${OPENROUTER_ORIGIN}/api/v1/key`,
    headers: { authorization: `Bearer ${apiKey}` },
  }),
};
