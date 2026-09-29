import { ApiError } from "@google/genai";
import { GeminiQuotaError } from "@/lib/errors/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TOO_MANY_REQUESTS_STATUS = 429;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The SDK has already retried by the time a 429 surfaces, so the quota is spent
// for minutes, not milliseconds; callers wait it out rather than fail.
/** A Gemini SDK error as the app's typed error: a 429 becomes a quota error, anything else is unchanged. */
export function toGeminiError(error: unknown): unknown {
  return error instanceof ApiError && error.status === TOO_MANY_REQUESTS_STATUS
    ? new GeminiQuotaError(`Gemini's quota or rate limit is spent: ${error.message}`)
    : error;
}
