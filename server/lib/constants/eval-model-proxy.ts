// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every agent turn resends the whole transcript, including the files it has read.
/** The largest chat-completions body the eval model proxy accepts. */
export const EVAL_MODEL_PROXY_BODY_LIMIT_BYTES = 8 * 1024 * 1024;

/** Model calls one eval run may make per window. */
export const EVAL_MODEL_PROXY_RATE_LIMIT = 120;

/** The eval model proxy's rate-limit window, in seconds. */
export const EVAL_MODEL_PROXY_RATE_LIMIT_WINDOW_SECONDS = 60;

// A long agent turn can stream for minutes: a free endpoint writes about 60
// tokens a second, so a full 32k-token answer turn takes most of ten. This only
// stops a hung upstream.
/** Wall time one forwarded call may take before the proxy aborts it. */
export const EVAL_MODEL_PROXY_UPSTREAM_TIMEOUT_MS = 600_000;
