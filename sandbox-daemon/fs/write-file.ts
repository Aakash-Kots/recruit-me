import { randomBytes } from "node:crypto";
import { open, readFile, rename, stat } from "node:fs/promises";
import { FsWriteConflictError } from "@/lib/errors/workbench";
import { sha256Hex } from "./content-hash.ts";
import { toSafeWorktreePath } from "./git-safety.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteWorktreeFileInput = {
  worktreePath: string;
  path: string;
  content: string;
  baseHash: string;
};

/** The saved file's fresh hash and mtime, plus the line delta this save applied. */
export type WriteWorktreeFileResult = {
  contentHash: string;
  mtimeMs: number;
  linesAdded: number;
  linesRemoved: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A single-hunk approximation, not a full diff: it trims the common head and
// tail so telemetry sees a plausible +/- without an O(n·m) edit-distance pass.
function countLineChanges(
  previous: string,
  next: string,
): { added: number; removed: number } {
  if (previous === next) return { added: 0, removed: 0 };

  const previousLines = previous.split("\n");
  const nextLines = next.split("\n");
  const shorter = Math.min(previousLines.length, nextLines.length);

  let start = 0;
  while (start < shorter && previousLines[start] === nextLines[start]) {
    start += 1;
  }

  let previousEnd = previousLines.length;
  let nextEnd = nextLines.length;
  while (
    previousEnd > start &&
    nextEnd > start &&
    previousLines[previousEnd - 1] === nextLines[nextEnd - 1]
  ) {
    previousEnd -= 1;
    nextEnd -= 1;
  }

  return { added: nextEnd - start, removed: previousEnd - start };
}

// Optimistic-concurrency and crash-atomic: the base hash is checked against the
// live disk copy first, then the new bytes land through a temp file and rename.
/** Save one worktree file, or throw a conflict when disk moved under the editor. */
export async function writeWorktreeFile({
  worktreePath,
  path,
  content,
  baseHash,
}: WriteWorktreeFileInput): Promise<WriteWorktreeFileResult> {
  const absolute = toSafeWorktreePath({ worktreePath, relativePath: path });

  let previous;
  try {
    previous = await readFile(absolute);
  } catch {
    // A file the editor read but that is now gone is a conflict, not a create:
    // something removed it, and the editor re-reads to learn what happened.
    throw new FsWriteConflictError();
  }
  if (sha256Hex(previous) !== baseHash) throw new FsWriteConflictError();

  const bytes = Buffer.from(content, "utf8");
  const temporary = `${absolute}.${randomBytes(6).toString("hex")}.tmp`;
  const handle = await open(temporary, "w");
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, absolute);

  const stats = await stat(absolute);
  const { added, removed } = countLineChanges(previous.toString("utf8"), content);

  return {
    contentHash: sha256Hex(bytes),
    mtimeMs: Math.floor(stats.mtimeMs),
    linesAdded: added,
    linesRemoved: removed,
  };
}
