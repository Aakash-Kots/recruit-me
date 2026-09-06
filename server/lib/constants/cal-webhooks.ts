// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Header carrying the HMAC-SHA256 of the raw body. */
export const CAL_WEBHOOK_SIGNATURE_HEADER = "x-cal-signature-256";

// Cal.com sends a bare hex digest where GitHub prefixes its algorithm, which is
// the whole difference between the two providers' signatures.
/** What Cal.com puts before its digest, which is nothing. */
export const CAL_WEBHOOK_SIGNATURE_PREFIX = "";

// Recorded on the delivery rather than branched on: a version change should be
// visible to whoever debugs the first delivery that stops parsing.
/** Header naming the payload version Cal.com sent. */
export const CAL_WEBHOOK_VERSION_HEADER = "x-cal-webhook-version";

// Checked before the database is touched, so a scan for open webhook paths
// costs nothing. Matches the shape endpoint tokens are minted in.
/** What a well-formed ingress path segment looks like. */
export const CAL_ENDPOINT_TOKEN_PATTERN = /^[0-9a-f]{32}$/;
