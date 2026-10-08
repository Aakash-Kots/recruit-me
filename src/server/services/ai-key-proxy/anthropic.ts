import { ANTHROPIC_MODEL_PRICES } from "@/lib/constants/ai-key-prices";
import {
  ANTHROPIC_API_VERSION,
  ANTHROPIC_ERROR_TYPES,
  ANTHROPIC_ORIGIN,
} from "@/lib/constants/anthropic";
import { AnthropicErrorType } from "@/lib/enums/ai";
import { AiPricingSource, AiUsageFormat } from "@/lib/enums/ai-keys";
import type { AiProviderAdapter } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Fast mode bills twice the standard rate and US-only inference 1.1x; both are
// request parameters the usage block does not echo back.
const ANTHROPIC_FAST_MODE_MULTIPLIER = 2;
const ANTHROPIC_US_INFERENCE_MULTIPLIER = 1.1;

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
    error: {
      type: ANTHROPIC_ERROR_TYPES[status] ?? AnthropicErrorType.Api,
      message,
    },
  }),
  buildVerificationRequest: (apiKey) => ({
    url: `${ANTHROPIC_ORIGIN}/v1/models?limit=1`,
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_API_VERSION,
    },
  }),
};
