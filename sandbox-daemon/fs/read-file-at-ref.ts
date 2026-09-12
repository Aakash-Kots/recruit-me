import { isAbsolute } from "node:path";
import { FsPathInvalidError } from "@/lib/errors/workbench";
import { runGitRaw } from "../git/run-git.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadFileAtRefInput = {
  worktreePath: string;
  path: string;
  ref: string;
};

/** A file as it stood at a ref: absent means the ref predates it, not an error. */
export type ReadFileAtRefResult = {
  exists: boolean;
  content: string;
  isBinary: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The left side of the diff: `git show` reads the ref's blob, and a path the ref
// never held is an empty document rather than a failure the diff cannot render.
/** Read a file's contents at a git ref, or report that the ref predates it. */
export async function readFileAtRef({
  worktreePath,
  path,
  ref,
}: ReadFileAtRefInput): Promise<ReadFileAtRefResult> {
  if (isAbsolute(path) || path.includes("\u0000") || path.includes("..")) {
    throw new FsPathInvalidError();
  }

  try {
    const content = await runGitRaw({
      args: ["show", `${ref}:${path}`],
      cwd: worktreePath,
    });
    if (content.includes("\u0000")) {
      return { exists: true, content: "", isBinary: true };
    }
    return { exists: true, content, isBinary: false };
  } catch {
    return { exists: false, content: "", isBinary: false };
  }
}
