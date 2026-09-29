import { GEMINI_MODEL_PRICES } from "@/lib/constants/ai-key-prices";
import { AiPricingSource, AiUsageFormat } from "@/lib/enums/ai-keys";
import type { AiProviderAdapter } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const GEMINI_ORIGIN = "https://generativelanguage.googleapis.com";

// The model is a path segment here, not a body field; group 1 captures it.
const GEMINI_MODEL_PATH = /^\/v1beta\/models\/([^/:]+):/;

// Google's canonical status names, which its SDKs print alongside the message.
const GEMINI_ERROR_STATUSES: Readonly<Record<number, string>> = {
  400: "INVALID_ARGUMENT",
  401: "UNAUTHENTICATED",
  402: "RESOURCE_EXHAUSTED",
  403: "PERMISSION_DENIED",
  404: "NOT_FOUND",
  413: "INVALID_ARGUMENT",
  429: "RESOURCE_EXHAUSTED",
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Forwards the Gemini API's generate and count calls, as Gemini CLI and the GenAI SDKs make them. */
export const geminiAdapter: AiProviderAdapter = {
  origin: GEMINI_ORIGIN,
  pricingSource: AiPricingSource.PriceTable,
  prices: GEMINI_MODEL_PRICES,
  routes: [
    {
      pattern:
        /^\/v1beta\/models\/[^/:]+:(generateContent|streamGenerateContent)$/,
      usageFormat: AiUsageFormat.GeminiGenerateContent,
    },
    { pattern: /^\/v1beta\/models\/[^/:]+:countTokens$/, usageFormat: null },
  ],
  forwardedHeaders: [
    "accept",
    "content-type",
    "user-agent",
    "x-goog-api-client",
  ],
  buildAuthHeaders: (apiKey) => ({ "x-goog-api-key": apiKey }),
  readModel: ({ path }) => GEMINI_MODEL_PATH.exec(path)?.[1] ?? null,
  prepareBody: ({ body }) => ({ ...body }),
  readCostMultiplier: () => 1,
  formatError: ({ status, message }) => ({
    error: {
      code: status,
      message,
      status: GEMINI_ERROR_STATUSES[status] ?? "INTERNAL",
    },
  }),
  buildVerificationRequest: (apiKey) => ({
    url: `${GEMINI_ORIGIN}/v1beta/models?pageSize=1`,
    headers: { "x-goog-api-key": apiKey },
  }),
};
