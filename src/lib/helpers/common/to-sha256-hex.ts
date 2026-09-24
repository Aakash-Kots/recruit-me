// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Web Crypto rather than node:crypto, so the same helper runs in the browser,
// Next.js and the Bun Hono server alike.
/** Hash a UTF-8 string with SHA-256 and return it as lowercase hex. */
export async function toSha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
