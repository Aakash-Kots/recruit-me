// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The status gate closes ingest 15 minutes after submit or close, so the TTL
// only bounds a token left lying around before the assessment starts.
/** How long a minted harness push token stays valid. */
export const HARNESS_PUSH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// Short-lived because it only has to survive the one-line install exchanging it
// for a push token.
/** How long a harness setup token stays valid. */
export const HARNESS_SETUP_TOKEN_TTL_MS = 10 * 60 * 1000;

// A hook-based client posts one request per tool call, far more chatty than the
// sandbox daemon's batched telemetry.
/** Harness telemetry requests accepted per assessment per minute. */
export const HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE = 600;

/** The most agent sessions one assessment may hold before new ones are rejected. */
export const HARNESS_MAX_SESSIONS_PER_ASSESSMENT = 50;
