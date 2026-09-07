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

// Deliveries about one repository must be applied one at a time, and a delivery
// naming no repository still needs a bucket of its own — a shared null key would
// serialize every installation event behind one another.
/** Prefix for the concurrency key of a delivery about a repository. */
export const GITHUB_WEBHOOK_REPOSITORY_KEY_PREFIX = "repository:";

/** Prefix for the concurrency key of a delivery that names no repository. */
export const GITHUB_WEBHOOK_DELIVERY_KEY_PREFIX = "delivery:";
