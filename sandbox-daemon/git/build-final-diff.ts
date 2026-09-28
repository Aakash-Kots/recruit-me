import {
  WORKBENCH_FOLLOW_UP_DIFF_MAX_BYTES,
  WORKBENCH_REPO_PATH,
} from "@/lib/constants/workbench";
import type { DaemonFinalDiff } from "@/lib/schemas";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runGit, runGitRaw } from "./run-git.ts";

// /////////////////////////////////////////////
/* Diff */
// /////////////////////////////////////////////

// A private index snapshots commits, staged and unstaged edits and untracked
// files in one tree without touching the candidate's own index or status.
/** Everything the candidate changed since `checkoutSha`, as one capped patch. */
export async function buildFinalDiff(checkoutSha: string): Promise<DaemonFinalDiff> {
  const directory = await mkdtemp(join(tmpdir(), "final-diff-"));
  const indexEnv = { GIT_INDEX_FILE: join(directory, "index") };

  try {
    await runGit({ args: ["add", "-A"], cwd: WORKBENCH_REPO_PATH, env: indexEnv });
    const tree = await runGit({
      args: ["write-tree"],
      cwd: WORKBENCH_REPO_PATH,
      env: indexEnv,
    });
    const patch = await runGitRaw({
      args: ["diff", "-p", "-M", "--no-color", checkoutSha, tree],
      cwd: WORKBENCH_REPO_PATH,
    });

    const bytes = new TextEncoder().encode(patch);
    if (bytes.byteLength <= WORKBENCH_FOLLOW_UP_DIFF_MAX_BYTES) {
      return { patch, truncated: false };
    }

    return {
      patch: new TextDecoder().decode(
        bytes.subarray(0, WORKBENCH_FOLLOW_UP_DIFF_MAX_BYTES),
      ),
      truncated: true,
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
