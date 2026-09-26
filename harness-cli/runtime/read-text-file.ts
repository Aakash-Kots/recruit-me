import { readFile } from "node:fs/promises";

// /////////////////////////////////////////////
/* Reader */
// /////////////////////////////////////////////

// Only a missing file means "absent"; a permission or directory error is a real
// fault and propagates, so callers never mistake an unreadable file for a fresh one.
/** Read a UTF-8 file, or null when it does not exist. */
export async function readTextFile(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
