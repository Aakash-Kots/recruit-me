// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Git hashes a `blob <size>\0` header ahead of the bytes; Web Crypto keeps this
// usable on the Bun server and in tests alike.
/** The SHA-1 git names a file's bytes by, as lowercase hex. */
export async function toGitBlobSha(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const digest = await crypto.subtle.digest(
    "SHA-1",
    await new Blob([header, bytes]).arrayBuffer(),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
