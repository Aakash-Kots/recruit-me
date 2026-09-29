import { chmod, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One file to replace in a single rename. */
export type WriteFileAtomicInput = {
  path: string;
  contents: string;
  /** Permission bits for the new file; the process umask default when absent. */
  mode?: number;
};

// /////////////////////////////////////////////
/* Writer */
// /////////////////////////////////////////////

// A temp file in the same directory, then a rename, so a crash mid-write leaves
// the old file whole rather than a truncated one.
/** Replace a file atomically, creating its directory when missing. */
export async function writeFileAtomic({
  path,
  contents,
  mode,
}: WriteFileAtomicInput): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tempPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(tempPath, contents, mode === undefined ? {} : { mode });
    // Set again past the umask, so a copied mode comes back exactly.
    if (mode !== undefined) await chmod(tempPath, mode);
    await rename(tempPath, path);
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }
}
