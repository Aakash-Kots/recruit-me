import { createHash } from "node:crypto";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The editor's optimistic-concurrency token: read and write hash the same UTF-8
// bytes, so a save only conflicts when the file on disk actually diverged.
/** SHA-256 of a file's UTF-8 bytes, as the hex the write path compares on. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}
