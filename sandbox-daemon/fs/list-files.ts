import { WORKBENCH_LIST_FILES_MAX } from "@/lib/constants/workbench";
import type { FsFileEntry } from "@/lib/schemas";
import { runGitRaw } from "../git/run-git.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListWorktreeFilesInput = {
  worktreePath: string;
};

/** The flat file index quick-open filters, and whether it hit its cap. */
export type ListWorktreeFilesResult = {
  files: FsFileEntry[];
  truncated: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function splitNul(raw: string): string[] {
  return raw.split("\u0000").filter((entry) => entry !== "");
}

// Tracked plus untracked-but-not-ignored, so a file the candidate just created
// is openable before it is ever committed; `.gitignore` is honoured throughout.
/** Index a worktree's files for quick-open, capped so a huge tree stays bounded. */
export async function listWorktreeFiles({
  worktreePath,
}: ListWorktreeFilesInput): Promise<ListWorktreeFilesResult> {
  const [tracked, untracked] = await Promise.all([
    runGitRaw({ args: ["ls-files", "-z"], cwd: worktreePath }),
    runGitRaw({
      args: ["ls-files", "--others", "--exclude-standard", "-z"],
      cwd: worktreePath,
    }),
  ]);

  const unique = new Set([...splitNul(tracked), ...splitNul(untracked)]);
  const sorted = [...unique].sort();
  const truncated = sorted.length > WORKBENCH_LIST_FILES_MAX;
  const kept = truncated ? sorted.slice(0, WORKBENCH_LIST_FILES_MAX) : sorted;

  return { files: kept.map((path) => ({ path })), truncated };
}
