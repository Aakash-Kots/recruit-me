import { createHash } from "node:crypto";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A plain digest rather than a slow hash: the token is 32 random bytes, so
// there is nothing to brute-force, and every hook authenticates with it.
/** The digest stored for a device token; the plaintext is never persisted. */
export function hashAgenticDeviceToken(deviceToken: string): string {
  return createHash("sha256").update(deviceToken).digest("hex");
}
