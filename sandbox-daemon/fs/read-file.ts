import { readFile, stat } from "node:fs/promises";
import { WORKBENCH_READ_FILE_MAX_BYTES } from "@/lib/constants/workbench";
import {
  FsFileBinaryError,
  FsFileNotFoundError,
  FsFileTooLargeError,
} from "@/lib/errors/workbench";
import { sha256Hex } from "./content-hash.ts";
import { hasNulByte } from "./detect-binary.ts";
import { toSafeWorktreePath } from "./git-safety.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadWorktreeFileInput = {
  worktreePath: string;
  path: string;
};

/** One file's editable contents plus the hash and mtime the editor tracks it by. */
export type ReadWorktreeFileResult = {
  content: string;
  contentHash: string;
  mtimeMs: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Reads the working tree, not the index: the editor edits what is on disk, so a
// terminal write is visible here the moment it lands, hash and all.
/** Read one worktree file as editable text, or throw why it cannot be opened. */
export async function readWorktreeFile({
  worktreePath,
  path,
}: ReadWorktreeFileInput): Promise<ReadWorktreeFileResult> {
  const absolute = toSafeWorktreePath({ worktreePath, relativePath: path });

  let stats;
  try {
    stats = await stat(absolute);
  } catch {
    throw new FsFileNotFoundError();
  }
  if (!stats.isFile()) throw new FsFileNotFoundError();
  if (stats.size > WORKBENCH_READ_FILE_MAX_BYTES) throw new FsFileTooLargeError();

  const bytes = await readFile(absolute);
  if (hasNulByte(bytes)) throw new FsFileBinaryError();

  return {
    content: bytes.toString("utf8"),
    contentHash: sha256Hex(bytes),
    mtimeMs: Math.floor(stats.mtimeMs),
  };
}
