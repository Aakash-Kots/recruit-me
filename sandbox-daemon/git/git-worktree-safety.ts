import { stat } from "node:fs/promises";
import type { WorkbenchWorktree, WorktreeSafety } from "@/lib/schemas";
import { runGit, runGitRaw } from "./run-git.ts";
import { toSafeWorktreePath } from "../fs/git-safety.ts";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Commits reachable from HEAD but from no `origin/*` ref: the work a pause must
// push, whether or not the branch has ever gained an upstream to track it.
async function countUnpushed(cwd: string): Promise<number> {
  try {
    const out = await runGit({
      args: ["rev-list", "--count", "HEAD", "--not", "--remotes=origin"],
      cwd,
    });
    const count = Number.parseInt(out, 10);
    return Number.isNaN(count) ? 0 : count;
  } catch {
    return 0;
  }
}

// `--porcelain=v1 -z` frames each change as `XY PATH\0`, with a rename trailing
// its old path in a second NUL field; untracked (`??`) rows carry no tracked mtime.
function parseDirtyTrackedPaths(raw: string): {
  changeCount: number;
  trackedPaths: string[];
} {
  const tokens = raw.split("\u0000").filter((token) => token !== "");
  const trackedPaths: string[] = [];
  let changeCount = 0;

  let index = 0;
  while (index < tokens.length) {
    const entry = tokens[index];
    if (entry === undefined) break;
    const status = entry.slice(0, 2);
    const path = entry.slice(3);
    changeCount += 1;

    // A rename or copy spends a second field on the old path, which is not a
    // change of its own and must not be counted or stat-ed.
    const isRenameOrCopy = status.startsWith("R") || status.startsWith("C");
    if (status !== "??") trackedPaths.push(path);
    index += isRenameOrCopy ? 2 : 1;
  }

  return { changeCount, trackedPaths };
}

// The oldest dirty tracked file's mtime, so the header can warn once work has sat
// uncommitted past the threshold; a file gone since the listing is skipped.
async function readOldestUncommittedAt(
  worktreePath: string,
  trackedPaths: string[],
): Promise<number | null> {
  const mtimes = await Promise.all(
    trackedPaths.map(async (path) => {
      try {
        const stats = await stat(
          toSafeWorktreePath({ worktreePath, relativePath: path }),
        );
        return Math.floor(stats.mtimeMs);
      } catch {
        return null;
      }
    }),
  );

  const present = mtimes.filter((value): value is number => value !== null);
  if (present.length === 0) return null;
  return Math.min(...present);
}

// /////////////////////////////////////////////
/* Safety */
// /////////////////////////////////////////////

// Advisory only: never blocks an action, only feeds the header's stale-work
// warning and the rail badge, so a candidate is never surprised by lost work.
/** Read one worktree's uncommitted and unpushed exposure. */
export async function computeWorktreeSafety(
  worktree: WorkbenchWorktree,
): Promise<WorktreeSafety> {
  const porcelain = await runGitRaw({
    args: ["status", "--porcelain=v1", "-z"],
    cwd: worktree.path,
  });
  const { changeCount, trackedPaths } = parseDirtyTrackedPaths(porcelain);

  const [unpushedCommitCount, oldestUncommittedAt] = await Promise.all([
    countUnpushed(worktree.path),
    readOldestUncommittedAt(worktree.path, trackedPaths),
  ]);

  return {
    worktreeId: worktree.id,
    uncommittedChangeCount: changeCount,
    unpushedCommitCount,
    oldestUncommittedAt,
  };
}

// A worktree whose path is gone is dropped rather than failing the whole batch
// the status interval broadcasts, exactly like the git-status feed beside it.
/** Read safety state for every given worktree, skipping any that cannot be read. */
export async function readWorktreeSafeties(
  worktrees: readonly WorkbenchWorktree[],
): Promise<WorktreeSafety[]> {
  const settled = await Promise.all(
    worktrees.map((worktree) =>
      computeWorktreeSafety(worktree).catch(() => null),
    ),
  );
  return settled.filter((safety): safety is WorktreeSafety => safety !== null);
}
