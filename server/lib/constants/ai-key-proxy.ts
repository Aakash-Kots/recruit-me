// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Largest request body the proxy forwards; Anthropic's own limit is 32 MB. */
export const AI_KEY_PROXY_BODY_LIMIT_BYTES = 32 * 1024 * 1024;

/** Proxied requests one assessment may make per minute, well above an agent's pace. */
export const AI_KEY_PROXY_RATE_LIMIT_PER_MINUTE = 240;
