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

// A per-tool-call hook blocks the agent until we answer, so the ceiling trades a
// dropped event for never stalling the candidate's turn past a few seconds.
/** Seconds a turn-time Claude hook (prompt, tool, stop) waits on our endpoint before Claude gives up. */
export const HARNESS_HOOK_TURN_TIMEOUT_SECONDS = 3;

// SessionEnd fires as the process exits, so it gets a tighter budget than a
// mid-turn hook: a slow answer here only delays the shell prompt returning.
/** Seconds a SessionEnd Claude hook waits on our endpoint before Claude gives up. */
export const HARNESS_HOOK_SESSION_END_TIMEOUT_SECONDS = 2;

// A single hook body is one tool call's payload; the ceiling is generous because
// a large Write or Read output is capped downstream, not rejected at the edge.
/** Largest Claude hook request body the endpoint accepts, in bytes. */
export const HOOK_BODY_LIMIT_BYTES = 8 * 1024 * 1024;

// A fixed namespace makes uuidv5 deterministic across processes, so the same
// hook key always yields the same client event id and dedups on redelivery.
/** The uuidv5 namespace that turns a hook's natural key into a stable client event id. */
export const HARNESS_EVENT_NAMESPACE = "a7c1e6d2-9b34-4f88-8e21-0c5d3a9f7b62";

// Matched against the basename of a Read path; a hit drops the tool output so a
// secret file's contents never enter the transcript, while the read still shows.
/** Basename globs whose file contents are withheld from a captured Read tool result. */
export const HARNESS_SENSITIVE_FILE_PATTERNS = [
  ".env*",
  "*.pem",
  "id_*",
  "*.key",
] as const;
