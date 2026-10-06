import {
  WORKBENCH_FOLLOW_UP_BRANCH_NAME,
  WORKBENCH_FOLLOW_UP_PUSH_URL,
  WORKBENCH_GIT_CREDENTIAL_HELPER_NAME,
  WORKBENCH_REPO_PATH,
} from "@/lib/constants/workbench";
import type { DaemonBootstrap } from "@/lib/schemas";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { runGit, succeedsGit } from "./run-git.ts";

// /////////////////////////////////////////////
/* Bootstrap */
// /////////////////////////////////////////////

// Written before the clone, because the clone is the first thing that needs a
// credential: the helper is what turns an anonymous HTTPS fetch into an
// installation-scoped one without a token ever reaching the candidate's shell.
/** Point the sandbox's git at the daemon's credential helper. */
export async function configureGlobalGit(): Promise<void> {
  await runGit({
    args: [
      "config",
      "--global",
      "credential.helper",
      WORKBENCH_GIT_CREDENTIAL_HELPER_NAME,
    ],
  });
  await runGit({
    args: ["config", "--global", "advice.detachedHead", "false"],
  });
}

/** Clone the assessment repository, or leave an existing clone alone. */
export async function cloneRepository(
  bootstrap: DaemonBootstrap,
): Promise<void> {
  if (existsSync(join(WORKBENCH_REPO_PATH, ".git"))) {
    await runGit({
      args: ["fetch", "--prune", "origin"],
      cwd: WORKBENCH_REPO_PATH,
    });
    return;
  }

  await runGit({
    args: [
      "clone",
      `https://github.com/${bootstrap.repository.fullName}.git`,
      WORKBENCH_REPO_PATH,
    ],
  });
}

/** Give the clone the candidate's authorship. */
export async function configureRepository(
  bootstrap: DaemonBootstrap,
): Promise<void> {
  await runGit({
    args: ["config", "user.name", bootstrap.identity.name],
    cwd: WORKBENCH_REPO_PATH,
  });
  await runGit({
    args: ["config", "user.email", bootstrap.identity.email],
    cwd: WORKBENCH_REPO_PATH,
  });
}

// Reuses the branch when it exists, so a restarted daemon keeps the candidate's
// edits; the push URL is set every run, so no bootstrap leaves the box pushable.
/** Put the clone on a local branch at the submitted commit, with pushing disabled. */
export async function checkoutFollowUp(checkoutSha: string): Promise<void> {
  const hasCommit = await succeedsGit({
    args: ["cat-file", "-e", `${checkoutSha}^{commit}`],
    cwd: WORKBENCH_REPO_PATH,
  });
  if (!hasCommit) {
    await runGit({
      args: ["fetch", "origin", checkoutSha],
      cwd: WORKBENCH_REPO_PATH,
    });
  }

  await runGit({
    args: ["config", "remote.origin.pushurl", WORKBENCH_FOLLOW_UP_PUSH_URL],
    cwd: WORKBENCH_REPO_PATH,
  });

  const branchExists = await succeedsGit({
    args: [
      "rev-parse",
      "--verify",
      `refs/heads/${WORKBENCH_FOLLOW_UP_BRANCH_NAME}`,
    ],
    cwd: WORKBENCH_REPO_PATH,
  });
  await runGit({
    args: branchExists
      ? ["checkout", WORKBENCH_FOLLOW_UP_BRANCH_NAME]
      : ["checkout", "-b", WORKBENCH_FOLLOW_UP_BRANCH_NAME, checkoutSha],
    cwd: WORKBENCH_REPO_PATH,
  });
}
