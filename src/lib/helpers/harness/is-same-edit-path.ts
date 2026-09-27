// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An agent-tool path is relative to the hook's working directory, which can sit
// below the repository root other paths are relative to.
/** Whether a ledger edit's path names the same file as a repository-relative path. */
export function isSameEditPath(repoPath: string, editPath: string): boolean {
  return repoPath === editPath || repoPath.endsWith(`/${editPath}`);
}
