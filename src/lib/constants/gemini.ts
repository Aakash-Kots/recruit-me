// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Google's OpenAI-compatible surface, so the one stage routed here reuses the
// OpenAI SDK and the structured-completion loop rather than a second vendor SDK.
/** Gemini's OpenAI-compatible chat completions base URL. */
export const GEMINI_OPENAI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/";

/** Wall time one Gemini request may take before the client gives up. */
export const GEMINI_REQUEST_TIMEOUT_MS = 120_000;

/** Transport-level retries per Gemini request. */
export const GEMINI_MAX_RETRIES = 1;
