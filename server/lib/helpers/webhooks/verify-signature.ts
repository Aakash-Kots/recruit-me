import { createHmac, timingSafeEqual } from "node:crypto";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VerifyWebhookSignatureInput = {
  /** The body exactly as it arrived; a re-serialized object will not match. */
  rawBody: string;
  secret: string;
  signature: string | null;
  /** "sha256=" for GitHub; providers that send a bare digest pass "". */
  prefix: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Returns a boolean rather than throwing: the ingress answers an unsigned
// request with 401, and a thrown error would surface as a 500, which GitHub
// treats as a failure worth redelivering forever.
/** Whether a raw body carries a valid HMAC-SHA256 signature for the secret. */
export function verifyWebhookSignature({
  rawBody,
  secret,
  signature,
  prefix,
}: VerifyWebhookSignatureInput): boolean {
  if (signature === null || !signature.startsWith(prefix)) return false;

  const expected = Buffer.from(
    createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"),
  );
  const received = Buffer.from(signature.slice(prefix.length));

  // timingSafeEqual throws on a length mismatch, and a truncated digest is
  // exactly what a prober sends first.
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}
