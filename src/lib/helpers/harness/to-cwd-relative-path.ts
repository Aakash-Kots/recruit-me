// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The hook reports an absolute path on the candidate's machine; the event stores
// a worktree-relative one, so anything outside the working directory is dropped
// rather than leaking a path from elsewhere on their disk.
type ToCwdRelativePathInput = {
  /** The tool input's `file_path`, absolute on the candidate's machine, or null. */
  absolutePath: string | null;
  /** The hook's working directory, or undefined when the hook omitted it. */
  cwd: string | undefined;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

function isSafeRelative(path: string): boolean {
  return (
    path.length > 0 && !path.startsWith("/") && !path.split("/").includes("..")
  );
}

// Null on anything that is not cleanly inside cwd, so the event's path always
// satisfies worktreeRelativePathSchema and never climbs out of the worktree.
/** Rebase an absolute tool path onto the hook's cwd, or null when it lies outside it. */
export function toCwdRelativePath({
  absolutePath,
  cwd,
}: ToCwdRelativePathInput): string | null {
  if (absolutePath === null || absolutePath === "") return null;

  if (!absolutePath.startsWith("/")) {
    return isSafeRelative(absolutePath) ? absolutePath : null;
  }

  if (cwd === undefined || cwd === "") return null;
  const base = cwd.endsWith("/") ? cwd.slice(0, -1) : cwd;
  if (!absolutePath.startsWith(`${base}/`)) return null;

  const relative = absolutePath.slice(base.length + 1);
  return isSafeRelative(relative) ? relative : null;
}
