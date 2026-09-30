import { isAbsolute, relative, resolve } from "node:path";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A read tool's `filePath` as a repo-relative path, or null when it points outside the repo. */
export function toRepoPath(repo: string, filePath: unknown): string | null {
  if (typeof filePath !== "string") return null;
  const path = relative(repo, resolve(repo, filePath));
  return path === "" || path.startsWith("..") || isAbsolute(path) ? null : path;
}
