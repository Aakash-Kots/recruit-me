import { isAbsolute, relative, resolve } from "node:path";
import { FsPathInvalidError } from "@/lib/errors/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToSafeWorktreePathInput = {
  worktreePath: string;
  relativePath: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The path arrives off the wire, so it is validated before it ever reaches the
// filesystem: absolute paths, `..` escapes, and NUL bytes are all refused here.
/** Resolve a client path against its worktree, throwing if it escapes the tree. */
export function toSafeWorktreePath({
  worktreePath,
  relativePath,
}: ToSafeWorktreePathInput): string {
  if (isAbsolute(relativePath) || relativePath.includes("\u0000")) {
    throw new FsPathInvalidError();
  }

  const absolute = resolve(worktreePath, relativePath);
  const back = relative(worktreePath, absolute);
  if (back === "" || back.startsWith("..") || isAbsolute(back)) {
    throw new FsPathInvalidError();
  }

  return absolute;
}
