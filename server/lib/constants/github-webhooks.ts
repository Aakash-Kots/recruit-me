// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Header carrying the HMAC-SHA256 of the raw body. */
export const GITHUB_WEBHOOK_SIGNATURE_HEADER = "x-hub-signature-256";

/** GitHub prefixes its digest with the algorithm; Cal.com sends a bare hex digest. */
export const GITHUB_WEBHOOK_SIGNATURE_PREFIX = "sha256=";

/** Header carrying the delivery id, which is also the idempotency key. */
export const GITHUB_WEBHOOK_DELIVERY_HEADER = "x-github-delivery";

/** Header carrying the event name; the body never states it. */
export const GITHUB_WEBHOOK_EVENT_HEADER = "x-github-event";
