// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// We hash it ourselves rather than lean on Better Auth's default scheme, so the
// stored identifier stays stable even if the plugin's own hashing changes later.
/** SHA-256 of the token, base64url-encoded with no padding. */
export async function hashMagicLinkToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );

  let binary = "";
  for (const byte of new Uint8Array(digest)) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
