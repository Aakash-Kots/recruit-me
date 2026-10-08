import { AnthropicErrorType } from "@/lib/enums/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The Anthropic API's origin. */
export const ANTHROPIC_ORIGIN = "https://api.anthropic.com";

/** The `anthropic-version` header sent when a caller sends none of its own. */
export const ANTHROPIC_API_VERSION = "2023-06-01";

/** Anthropic's error `type` for each HTTP status a proxy answers with; any other is `api_error`. */
export const ANTHROPIC_ERROR_TYPES: Readonly<
  Record<number, AnthropicErrorType>
> = {
  400: AnthropicErrorType.InvalidRequest,
  401: AnthropicErrorType.Authentication,
  402: AnthropicErrorType.Billing,
  403: AnthropicErrorType.Permission,
  404: AnthropicErrorType.NotFound,
  413: AnthropicErrorType.RequestTooLarge,
  429: AnthropicErrorType.RateLimit,
};
