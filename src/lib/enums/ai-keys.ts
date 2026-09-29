// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `ai_key_provider` pgEnum in schema.ts.
/** A model provider a workspace can hold a key for and lend to candidates through the proxy. */
export enum AiKeyProvider {
  Anthropic = "anthropic",
  OpenAi = "openai",
  OpenRouter = "openrouter",
  Gemini = "gemini",
}

/** Why a proxied request is or is not let through, judged per request. */
export enum AiKeyAccessDecision {
  Allowed = "allowed",
  Expired = "expired",
  Closed = "closed",
  ProviderNotEnabled = "provider_not_enabled",
  MissingOrganizationKey = "missing_organization_key",
  OverBudget = "over_budget",
}

/** The response shape a proxied route's usage is read from. */
export enum AiUsageFormat {
  AnthropicMessages = "anthropic_messages",
  OpenAiResponses = "openai_responses",
  OpenAiChatCompletions = "openai_chat_completions",
  GeminiGenerateContent = "gemini_generate_content",
}

/** How a provider's requests are costed: our price table, or the provider's own reported cost. */
export enum AiPricingSource {
  PriceTable = "price_table",
  ReportedCost = "reported_cost",
}
