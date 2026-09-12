import type { WorkbenchWorktree } from "@/lib/schemas";
import { runGit } from "./run-git.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The result of pushing one worktree's branch, error captured rather than thrown. */
export type WorktreePushOutcome = {
  worktreeId: string;
  branchName: string;
  pushed: boolean;
  error: string | null;
};

// /////////////////////////////////////////////
/* Push */
// /////////////////////////////////////////////

// The credential helper supplies the installation token, so a push is all it
// takes; it is idempotent, so an already-pushed branch is a harmless no-op.
async function pushOne(worktree: WorkbenchWorktree): Promise<WorktreePushOutcome> {
  try {
    await runGit({
      args: ["push", "origin", `HEAD:refs/heads/${worktree.branchName}`],
      cwd: worktree.path,
    });
    return {
      worktreeId: worktree.id,
      branchName: worktree.branchName,
      pushed: true,
      error: null,
    };
  } catch (error) {
    return {
      worktreeId: worktree.id,
      branchName: worktree.branchName,
      pushed: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// One failed push must not abort the others: a snapshot of the branches that did
// reach the remote is worth more than the first branch that could not.
/** Push every worktree's branch to its remote, collecting a per-branch outcome. */
export async function pushWorktreeBranches(
  worktrees: readonly WorkbenchWorktree[],
): Promise<WorktreePushOutcome[]> {
  return Promise.all(worktrees.map((worktree) => pushOne(worktree)));
}
