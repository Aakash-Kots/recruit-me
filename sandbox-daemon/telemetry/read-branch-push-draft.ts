import {
  WORKBENCH_BRANCH_PUSH_MAX_SHAS,
  WORKBENCH_REMOTE_BRANCH_REF_PREFIX,
  WORKBENCH_REPO_PATH,
} from "@/lib/constants/workbench";
import { readPushReflogEntry } from "@/lib/helpers/workbench/read-push-reflog-entry";
import { toBranchPushDraft } from "@/lib/helpers/workbench/to-branch-push-draft";
import type { WorkbenchWorktree } from "@/lib/schemas";
import type {
  DaemonBranchPushedIpcEvent,
  SessionEventDraft,
} from "@/lib/types/workbench";
import { runGit } from "../git/run-git.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadBranchPushDraftInput = {
  ipcEvent: DaemonBranchPushedIpcEvent;
  worktrees: readonly WorkbenchWorktree[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The hook fires for fetch and pull too, including the daemon's own fetch on
// restart; only the reflog says which move a push made, and where it started.
/** Confirm a remote-tracking ref move was a push and describe it, or return null. */
export async function readBranchPushDraft({
  ipcEvent,
  worktrees,
}: ReadBranchPushDraftInput): Promise<SessionEventDraft | null> {
  const branch = ipcEvent.ref.slice(WORKBENCH_REMOTE_BRANCH_REF_PREFIX.length);
  const reflog = await runGit({
    args: ["reflog", "show", "--format=%H%x00%gs", ipcEvent.ref],
    cwd: WORKBENCH_REPO_PATH,
  });
  const entry = readPushReflogEntry({ reflog, newSha: ipcEvent.newSha });
  if (!entry) return null;

  // A new branch has nothing on the remote to subtract, so every other remote
  // branch stands in for it and the baseline history drops out.
  const exclusion =
    entry.previousRemoteSha === null
      ? ["--not", `--exclude=origin/${branch}`, "--remotes=origin"]
      : [`^${entry.previousRemoteSha}`];
  const revList = await runGit({
    args: [
      "rev-list",
      `--max-count=${WORKBENCH_BRANCH_PUSH_MAX_SHAS + 1}`,
      ipcEvent.newSha,
      ...exclusion,
    ],
    cwd: WORKBENCH_REPO_PATH,
  });

  return toBranchPushDraft({
    branch,
    headSha: ipcEvent.newSha,
    previousRemoteSha: entry.previousRemoteSha,
    pushedShas: revList === "" ? [] : revList.split("\n"),
    worktrees,
  });
}
