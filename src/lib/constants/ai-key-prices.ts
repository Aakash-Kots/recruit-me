import type { AiModelPrice } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TokenPriceInput = {
  input: number;
  cached: number;
  output: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Integer nano-USD per token, so $1 per million tokens is 1000. Keys are the
// model ids the APIs accept; a dated snapshot of a listed id resolves to it.
// Seeded from each provider's price page on 2026-09-27.

/** $10 per 1,000 Anthropic server-side web searches. */
const ANTHROPIC_WEB_SEARCH_NANO_USD = 10_000_000;

/** Prices for Anthropic models the proxy lets candidates call. */
export const ANTHROPIC_MODEL_PRICES: Readonly<Record<string, AiModelPrice>> = {
  "claude-fable-5-1": {
    inputNanoUsd: 10_000,
    outputNanoUsd: 50_000,
    cacheReadNanoUsd: 250,
    cacheWrite5mNanoUsd: 12_500,
    cacheWrite1hNanoUsd: 20_000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-fable-5": {
    inputNanoUsd: 10_000,
    outputNanoUsd: 50_000,
    cacheReadNanoUsd: 1000,
    cacheWrite5mNanoUsd: 12_500,
    cacheWrite1hNanoUsd: 20_000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-opus-5-5": {
    inputNanoUsd: 4000,
    outputNanoUsd: 20_000,
    cacheReadNanoUsd: 200,
    cacheWrite5mNanoUsd: 5000,
    cacheWrite1hNanoUsd: 8000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-opus-5": {
    inputNanoUsd: 5000,
    outputNanoUsd: 25_000,
    cacheReadNanoUsd: 500,
    cacheWrite5mNanoUsd: 6250,
    cacheWrite1hNanoUsd: 10_000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-opus-4-8": {
    inputNanoUsd: 5000,
    outputNanoUsd: 25_000,
    cacheReadNanoUsd: 500,
    cacheWrite5mNanoUsd: 6250,
    cacheWrite1hNanoUsd: 10_000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-opus-4-7": {
    inputNanoUsd: 5000,
    outputNanoUsd: 25_000,
    cacheReadNanoUsd: 500,
    cacheWrite5mNanoUsd: 6250,
    cacheWrite1hNanoUsd: 10_000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-opus-4-6": {
    inputNanoUsd: 5000,
    outputNanoUsd: 25_000,
    cacheReadNanoUsd: 500,
    cacheWrite5mNanoUsd: 6250,
    cacheWrite1hNanoUsd: 10_000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-opus-4-5": {
    inputNanoUsd: 5000,
    outputNanoUsd: 25_000,
    cacheReadNanoUsd: 500,
    cacheWrite5mNanoUsd: 6250,
    cacheWrite1hNanoUsd: 10_000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-sonnet-5-5": {
    inputNanoUsd: 2000,
    outputNanoUsd: 10_000,
    cacheReadNanoUsd: 200,
    cacheWrite5mNanoUsd: 2500,
    cacheWrite1hNanoUsd: 4000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-sonnet-5": {
    inputNanoUsd: 2000,
    outputNanoUsd: 10_000,
    cacheReadNanoUsd: 200,
    cacheWrite5mNanoUsd: 2500,
    cacheWrite1hNanoUsd: 4000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-sonnet-4-6": {
    inputNanoUsd: 3000,
    outputNanoUsd: 15_000,
    cacheReadNanoUsd: 300,
    cacheWrite5mNanoUsd: 3750,
    cacheWrite1hNanoUsd: 6000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-sonnet-4-5": {
    inputNanoUsd: 3000,
    outputNanoUsd: 15_000,
    cacheReadNanoUsd: 300,
    cacheWrite5mNanoUsd: 3750,
    cacheWrite1hNanoUsd: 6000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
  "claude-haiku-4-5": {
    inputNanoUsd: 1000,
    outputNanoUsd: 5000,
    cacheReadNanoUsd: 100,
    cacheWrite5mNanoUsd: 1250,
    cacheWrite1hNanoUsd: 2000,
    webSearchRequestNanoUsd: ANTHROPIC_WEB_SEARCH_NANO_USD,
  },
};

// OpenAI caches automatically and does not bill writes. The pro models have no
// cached rate, so a cached token costs the full input price.
/** Prices for OpenAI models the proxy lets candidates call. */
export const OPENAI_MODEL_PRICES: Readonly<Record<string, AiModelPrice>> = {
  "gpt-5.5": cacheReadOnlyPrice({ input: 5000, cached: 500, output: 30_000 }),
  "gpt-5.5-pro": cacheReadOnlyPrice({
    input: 30_000,
    cached: 30_000,
    output: 180_000,
  }),
  "gpt-5.4": cacheReadOnlyPrice({ input: 2500, cached: 250, output: 15_000 }),
  "gpt-5.4-mini": cacheReadOnlyPrice({ input: 750, cached: 75, output: 4500 }),
  "gpt-5.4-nano": cacheReadOnlyPrice({ input: 200, cached: 20, output: 1250 }),
  "gpt-5.4-pro": cacheReadOnlyPrice({
    input: 30_000,
    cached: 30_000,
    output: 180_000,
  }),
  "gpt-5.3-codex": cacheReadOnlyPrice({
    input: 1750,
    cached: 175,
    output: 14_000,
  }),
  "gpt-5.2": cacheReadOnlyPrice({ input: 1750, cached: 175, output: 14_000 }),
  "gpt-5.2-pro": cacheReadOnlyPrice({
    input: 21_000,
    cached: 21_000,
    output: 168_000,
  }),
  "gpt-5.1": cacheReadOnlyPrice({ input: 1250, cached: 125, output: 10_000 }),
  "gpt-5": cacheReadOnlyPrice({ input: 1250, cached: 125, output: 10_000 }),
  "gpt-5-mini": cacheReadOnlyPrice({ input: 250, cached: 25, output: 2000 }),
  "gpt-5-nano": cacheReadOnlyPrice({ input: 50, cached: 5, output: 400 }),
  "gpt-5-pro": cacheReadOnlyPrice({
    input: 15_000,
    cached: 15_000,
    output: 120_000,
  }),
};

// Models with a long-prompt tier are priced at the upper tier throughout, so a
// budget can run out early but never late.
/** Prices for Gemini models the proxy lets candidates call. */
export const GEMINI_MODEL_PRICES: Readonly<Record<string, AiModelPrice>> = {
  "gemini-3.8-flash": cacheReadOnlyPrice({
    input: 750,
    cached: 75,
    output: 3750,
  }),
  "gemini-3.7-flash": cacheReadOnlyPrice({
    input: 750,
    cached: 75,
    output: 3750,
  }),
  "gemini-3.6-flash": cacheReadOnlyPrice({
    input: 750,
    cached: 75,
    output: 3750,
  }),
  "gemini-3.5-flash": cacheReadOnlyPrice({
    input: 1500,
    cached: 150,
    output: 9000,
  }),
  "gemini-3.5-flash-lite": cacheReadOnlyPrice({
    input: 300,
    cached: 30,
    output: 2500,
  }),
  "gemini-3.1-pro-preview": cacheReadOnlyPrice({
    input: 4000,
    cached: 400,
    output: 18_000,
  }),
  "gemini-2.5-pro": cacheReadOnlyPrice({
    input: 2500,
    cached: 250,
    output: 15_000,
  }),
  "gemini-2.5-flash": cacheReadOnlyPrice({
    input: 300,
    cached: 30,
    output: 2500,
  }),
  "gemini-2.5-flash-lite": cacheReadOnlyPrice({
    input: 100,
    cached: 10,
    output: 400,
  }),
};

// OpenRouter normally reports each response's cost. When a route does not, the
// tokens are priced at this deliberately high rate rather than going unbilled.
/** Fallback price for an OpenRouter response that reports tokens but no cost. */
export const OPENROUTER_UNREPORTED_COST_PRICE: AiModelPrice =
  cacheReadOnlyPrice({
    input: 10_000,
    cached: 10_000,
    output: 50_000,
  });

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Hoisted, so the tables above can call it before this line runs.
/** A price row for a provider that bills cache reads but not cache writes. */
function cacheReadOnlyPrice({
  input,
  cached,
  output,
}: TokenPriceInput): AiModelPrice {
  return {
    inputNanoUsd: input,
    outputNanoUsd: output,
    cacheReadNanoUsd: cached,
    cacheWrite5mNanoUsd: 0,
    cacheWrite1hNanoUsd: 0,
    webSearchRequestNanoUsd: 0,
  };
}
