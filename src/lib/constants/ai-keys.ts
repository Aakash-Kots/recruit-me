import { AiKeyProvider } from "@/lib/enums/ai-keys";
import type { AiResponseUsage } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Display names for each provider a workspace can hold a key for. */
export const AI_KEY_PROVIDER_LABELS: Readonly<Record<AiKeyProvider, string>> = {
  [AiKeyProvider.Anthropic]: "Anthropic",
  [AiKeyProvider.OpenAi]: "OpenAI",
  [AiKeyProvider.OpenRouter]: "OpenRouter",
  [AiKeyProvider.Gemini]: "Google Gemini",
};

/** Providers in the order settings and the candidate card list them. */
export const AI_KEY_PROVIDERS: readonly AiKeyProvider[] = [
  AiKeyProvider.Anthropic,
  AiKeyProvider.OpenAi,
  AiKeyProvider.OpenRouter,
  AiKeyProvider.Gemini,
];

/** Prefix on every candidate proxy key, so a leaked one is recognisable as ours. */
export const CANDIDATE_AI_KEY_PREFIX = "rmk_";

/** Where the Hono server mounts the proxy; each provider sits one segment below. */
export const AI_KEY_PROXY_PATH = "/api/ai-key";

/** Characters of a workspace key kept for its "•••• 4a2f" hint. */
export const ORGANIZATION_AI_KEY_HINT_LENGTH = 4;

/** Longest workspace key accepted on save; real keys are well under this. */
export const ORGANIZATION_AI_KEY_MAX_CHARACTERS = 512;

/** Budget a role assessment starts with when AI keys are first switched on, in US dollars. */
export const AI_BUDGET_DEFAULT_USD = 10;

/** Smallest per-assessment AI budget, in US dollars. */
export const AI_BUDGET_MIN_USD = 1;

/** Largest per-assessment AI budget, in US dollars. */
export const AI_BUDGET_MAX_USD = 200;

/** Budgets offered as one-click choices in assessment setup, in US dollars. */
export const AI_BUDGET_PRESETS_USD: readonly number[] = [5, 10, 25, 50];

/** Nano-USD in one US dollar, the unit spend is stored in. */
export const NANO_USD_PER_USD = 1_000_000_000;

/** A response's usage before any event has been read. */
export const EMPTY_AI_RESPONSE_USAGE: AiResponseUsage = {
  tokens: {
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 0,
    outputTokens: 0,
    webSearchRequests: 0,
  },
  reportedCostNanoUsd: null,
};
