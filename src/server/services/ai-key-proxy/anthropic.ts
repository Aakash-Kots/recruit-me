import { ANTHROPIC_MODEL_PRICES } from "@/lib/constants/ai-key-prices";
import { AiPricingSource, AiUsageFormat } from "@/lib/enums/ai-keys";
import type { AiProviderAdapter } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ANTHROPIC_ORIGIN = "https://api.anthropic.com";

// Sent only on the key check; proxied requests carry the client's own version.
const ANTHROPIC_VERIFY_API_VERSION = "2023-06-01";

// Fast mode bills twice the standard rate and US-only inference 1.1x; both are
// request parameters the usage block does not echo back.
const ANTHROPIC_FAST_MODE_MULTIPLIER = 2;
const ANTHROPIC_US_INFERENCE_MULTIPLIER = 1.1;

// Anthropic's own type names, so SDKs map the status to the right exception.
const ANTHROPIC_ERROR_TYPES: Readonly<Record<number, string>> = {
  400: "invalid_request_error",
  401: "authentication_error",
  402: "billing_error",
  403: "permission_error",
  404: "not_found_error",
  413: "request_too_large",
  429: "rate_limit_error",
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Forwards the Messages API, as Claude Code and the Anthropic SDKs call it. */
export const anthropicAdapter: AiProviderAdapter = {
  origin: ANTHROPIC_ORIGIN,
  pricingSource: AiPricingSource.PriceTable,
  prices: ANTHROPIC_MODEL_PRICES,
  routes: [
    {
      pattern: /^\/v1\/messages$/,
      usageFormat: AiUsageFormat.AnthropicMessages,
    },
    { pattern: /^\/v1\/messages\/count_tokens$/, usageFormat: null },
  ],
  forwardedHeaders: [
    "accept",
    "content-type",
    "user-agent",
    "anthropic-version",
    "anthropic-beta",
  ],
  buildAuthHeaders: (apiKey) => ({ "x-api-key": apiKey }),
  readModel: ({ body }) => (typeof body.model === "string" ? body.model : null),
  prepareBody: ({ body }) => ({ ...body }),
  readCostMultiplier: ({ body }) =>
    (body.speed === "fast" ? ANTHROPIC_FAST_MODE_MULTIPLIER : 1) *
    (body.inference_geo === "us" ? ANTHROPIC_US_INFERENCE_MULTIPLIER : 1),
  formatError: ({ status, message }) => ({
    type: "error",
    error: { type: ANTHROPIC_ERROR_TYPES[status] ?? "api_error", message },
  }),
  buildVerificationRequest: (apiKey) => ({
    url: `${ANTHROPIC_ORIGIN}/v1/models?limit=1`,
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERIFY_API_VERSION,
    },
  }),
};
