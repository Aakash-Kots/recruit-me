// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Never stored: OpenAI's error `type` strings, so an OpenAI-compatible client
// surfaces a proxy refusal as a provider error instead of failing to parse it.
/** The OpenAI error types the eval model proxy answers with. */
export enum OpenAiErrorType {
  InvalidRequest = "invalid_request_error",
  Authentication = "authentication_error",
  InsufficientQuota = "insufficient_quota",
  RateLimit = "rate_limit_error",
  /** The proxy could not reach OpenRouter at all. */
  Api = "api_error",
}
