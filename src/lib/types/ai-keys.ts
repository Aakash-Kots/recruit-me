import type {
  AiKeyProvider,
  AiPricingSource,
  AiUsageFormat,
} from "@/lib/enums/ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Tokens one proxied response reported, split by how each kind is billed. */
export type AiTokenUsage = {
  /** Uncached input only; cache reads and writes are counted separately. */
  inputTokens: number;
  cacheReadTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  /** Includes reasoning tokens, which every provider bills as output. */
  outputTokens: number;
  webSearchRequests: number;
};

/** What a usage reducer has read so far off one response. */
export type AiResponseUsage = {
  tokens: AiTokenUsage;
  /** The provider's own cost for the response, when it reports one (OpenRouter). */
  reportedCostNanoUsd: number | null;
};

/** One model's list prices in integer nano-USD per token (or per request). */
export type AiModelPrice = {
  inputNanoUsd: number;
  outputNanoUsd: number;
  cacheReadNanoUsd: number;
  cacheWrite5mNanoUsd: number;
  cacheWrite1hNanoUsd: number;
  webSearchRequestNanoUsd: number;
};

/** A workspace's stored key for one provider, as its settings page shows it. */
export type OrganizationAiKeySummary = {
  provider: AiKeyProvider;
  keyHint: string;
  lastVerifiedAt: Date;
};

/** A verified candidate key: the assessment it bills and the workspace key it spends. */
export type AuthenticatedAiKey = {
  assessmentId: string;
  provider: AiKeyProvider;
  providerApiKey: string;
};

/** The candidate's proxy key and what it may spend, shown while an assessment is in progress. */
export type CandidateAiKey = {
  token: string;
  apiOrigin: string;
  providers: readonly AiKeyProvider[];
  expiresAt: Date;
  budgetUsd: number;
  spentUsd: number;
};

/** The AI allowance pinned to an assessment, as the workspace sees it. */
export type AssessmentAiSpend = {
  providers: readonly AiKeyProvider[];
  budgetUsd: number;
  spentUsd: number;
};

/** One copy-paste block of environment variables that points a tool at the proxy. */
export type AiKeyEnvSnippet = {
  label: string;
  body: string;
};

/** One provider path the proxy forwards; every proxied route is a POST. */
export type AiProxyRoute = {
  /** Matched against the path after the provider segment, query excluded. */
  pattern: RegExp;
  /** How the response reports usage; null for a route the provider does not bill. */
  usageFormat: AiUsageFormat | null;
};

/** What an adapter reads a request's model, body and surcharge from. */
export type AiProxyRequestContext = {
  path: string;
  body: Readonly<Record<string, unknown>>;
};

/** A provider's own error body for a status and message, so its CLI prints the reason. */
export type AiProxyErrorInput = {
  status: number;
  message: string;
};

/** A cheap authenticated GET that succeeds only for a working key. */
export type AiKeyVerificationRequest = {
  url: string;
  headers: Record<string, string>;
};

/** Everything the proxy needs to forward, meter and price one provider's API. */
export type AiProviderAdapter = {
  origin: string;
  pricingSource: AiPricingSource;
  /** Model allowlist and prices; empty for a provider that reports its own cost. */
  prices: Readonly<Record<string, AiModelPrice>>;
  routes: readonly AiProxyRoute[];
  /** Lowercased client headers passed upstream; auth headers are never among them. */
  forwardedHeaders: readonly string[];
  buildAuthHeaders: (apiKey: string) => Record<string, string>;
  readModel: (context: AiProxyRequestContext) => string | null;
  /** The body sent upstream, e.g. with usage reporting switched on. */
  prepareBody: (context: AiProxyRequestContext) => Record<string, unknown>;
  readCostMultiplier: (context: AiProxyRequestContext) => number;
  formatError: (input: AiProxyErrorInput) => Record<string, unknown>;
  buildVerificationRequest: (apiKey: string) => AiKeyVerificationRequest;
};
