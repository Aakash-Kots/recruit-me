// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every agent turn resends the whole transcript, including the files it has read.
/** The largest Messages API body the eval model proxy accepts. */
export const EVAL_MODEL_PROXY_BODY_LIMIT_BYTES = 8 * 1024 * 1024;

/** Model calls one eval run may make per window. */
export const EVAL_MODEL_PROXY_RATE_LIMIT = 120;

/** The eval model proxy's rate-limit window, in seconds. */
export const EVAL_MODEL_PROXY_RATE_LIMIT_WINDOW_SECONDS = 60;

// A long agent turn thinks and then writes up to 64k tokens, which can stream for
// minutes. This only stops a hung upstream.
/** Wall time one forwarded call may take before the proxy aborts it. */
export const EVAL_MODEL_PROXY_UPSTREAM_TIMEOUT_MS = 600_000;

// The model rejects any non-default sampling parameter with a 400.
/** Request fields the proxy strips before forwarding. */
export const EVAL_MODEL_PROXY_STRIPPED_FIELDS: readonly string[] = [
  "temperature",
  "top_p",
  "top_k",
];

// The agent edits its own history (tool-output pruning, the final tools-off turn),
// which invalidates earlier thinking blocks; dropping them beats a 400.
/** The thinking config every forwarded call runs with, whatever the agent sent. */
export const EVAL_MODEL_PROXY_THINKING = {
  type: "adaptive",
  block_binding: { prefix_mismatch_behavior: "drop_block" },
};

// A false-positive classifier decline is retried on Anthropic's chosen fallback
// model instead of failing the review.
/** The server-side fallback mode every forwarded call opts into. */
export const EVAL_MODEL_PROXY_FALLBACKS = "default";

/** The `tool_choice` types that force a tool call, which the model rejects with a 400. */
export const ANTHROPIC_FORCED_TOOL_CHOICE_TYPES: readonly string[] = [
  "any",
  "tool",
];

/** The tool choice a forced one is rewritten to. */
export const EVAL_MODEL_PROXY_TOOL_CHOICE = { type: "auto" };

/** The automatic cache breakpoint added when the agent leaves a slot free. */
export const EVAL_MODEL_PROXY_CACHE_CONTROL = { type: "ephemeral" };

/** How many cache breakpoints one Messages API request may carry. */
export const ANTHROPIC_MAX_CACHE_BREAKPOINTS = 4;

/** Beta headers the proxy's own request fields need, merged with the agent's. */
export const EVAL_MODEL_PROXY_ANTHROPIC_BETAS: readonly string[] = [
  "thinking-binding-controls-2026-08-01",
  "server-side-fallback-2026-07-01",
];
