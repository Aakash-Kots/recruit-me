import type { WorkbenchWorktree, WorktreeGitStatus } from "@/lib/schemas";
import { runGit } from "./run-git.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const UPSTREAM_PREFIX = "# branch.upstream ";
const AHEAD_BEHIND_PREFIX = "# branch.ab ";
const AHEAD_BEHIND_PATTERN = /^# branch\.ab \+(\d+) -(\d+)/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parseAheadBehind(line: string): { ahead: number; behind: number } {
  const match = line.match(AHEAD_BEHIND_PATTERN);
  if (match === null) return { ahead: 0, behind: 0 };
  return { ahead: Number(match[1] ?? "0"), behind: Number(match[2] ?? "0") };
}

// Commits reachable from HEAD but from no `origin/*` ref: the work that would be
// lost on delete, whether or not the branch has ever gained an upstream.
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

// /////////////////////////////////////////////
/* Status */
// /////////////////////////////////////////////

// The porcelain v2 `--branch` header carries the upstream and ahead/behind on
// its own `#` lines; every other line is one changed path in the working tree.
/** Read one worktree's live git state straight from its working tree. */
export async function computeWorktreeGitStatus(
  worktree: WorkbenchWorktree,
): Promise<WorktreeGitStatus> {
  const porcelain = await runGit({
    args: ["status", "--porcelain=v2", "--branch"],
    cwd: worktree.path,
  });
  const lines = porcelain.split("\n").filter((line) => line !== "");

  let upstreamBranch: string | null = null;
  let ahead = 0;
  let behind = 0;
  let dirtyFileCount = 0;
  for (const line of lines) {
    if (line.startsWith(UPSTREAM_PREFIX)) {
      upstreamBranch = line.slice(UPSTREAM_PREFIX.length).trim();
      continue;
    }
    if (line.startsWith(AHEAD_BEHIND_PREFIX)) {
      const parsed = parseAheadBehind(line);
      ahead = parsed.ahead;
      behind = parsed.behind;
      continue;
    }
    if (line.startsWith("#")) continue;
    dirtyFileCount += 1;
  }

  return {
    worktreeId: worktree.id,
    ahead,
    behind,
    isDirty: dirtyFileCount > 0,
    dirtyFileCount,
    unpushedCommitCount: await countUnpushed(worktree.path),
    upstreamBranch,
  };
}

// A worktree whose path is gone (a materialize that failed, a manual removal) is
// dropped rather than failing the whole batch the interval broadcasts.
/** Read git state for every given worktree, skipping any that cannot be read. */
export async function readWorktreeGitStatuses(
  worktrees: readonly WorkbenchWorktree[],
): Promise<WorktreeGitStatus[]> {
  const settled = await Promise.all(
    worktrees.map((worktree) =>
      computeWorktreeGitStatus(worktree).catch(() => null),
    ),
  );
  return settled.filter(
    (status): status is WorktreeGitStatus => status !== null,
  );
}
