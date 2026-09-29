// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Set explicitly for the same reason as OpenRouter's bounds: SDK defaults compose
// into long silent waits. Per-call timeouts (uploads, video calls) override this.
/** Wall time one Gemini API request may take before the client gives up. */
export const GEMINI_REQUEST_TIMEOUT_MS = 60_000;

// The SDK counts the first try as an attempt, so 3 is two retries.
/** How many times the Gemini client tries a request that failed retryably. */
export const GEMINI_MAX_ATTEMPTS = 3;
