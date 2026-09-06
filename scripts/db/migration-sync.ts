// Keep every worktree on a single, shared Drizzle migration sequence by syncing
// the migrations folder from origin/main and publishing new migrations back to it.

import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MIGRATIONS_DIR = "src/server/db/migrations";
const MAIN_REF = "origin/main";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Run a git command with inherited stdio, throwing if it exits non-zero. */
function git(args: string[]): void {
  const result = Bun.spawnSync(["git", ...args], {
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  if (!result.success) {
    throw new Error(`git ${args.join(" ")} failed (exit ${result.exitCode})`);
  }
}

// /////////////////////////////////////////////
/* Migration Sync */
// /////////////////////////////////////////////

/** Sorted list of migration SQL filenames currently in the migrations folder. */
export function listMigrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

/** Replace the local migrations folder with origin/main's canonical copy. */
export function syncMigrationsFromMain(): void {
  git(["fetch", "origin", "main"]);
  rmSync(MIGRATIONS_DIR, { recursive: true, force: true });
  git(["checkout", MAIN_REF, "--", MIGRATIONS_DIR]);
  // Leave changes unstaged so `git status` shows an intuitive diff against the branch.
  git(["reset", "--quiet", "--", MIGRATIONS_DIR]);
}

/** Publish the current migrations folder to origin/main via a throwaway worktree. */
export function pushMigrationsToMain(commitMessage: string): void {
  const worktreePath = mkdtempSync(join(tmpdir(), "rm-migrations-"));
  try {
    git(["worktree", "add", "--detach", worktreePath, MAIN_REF]);
    const target = join(worktreePath, MIGRATIONS_DIR);
    rmSync(target, { recursive: true, force: true });
    cpSync(MIGRATIONS_DIR, target, { recursive: true });
    git(["-C", worktreePath, "add", MIGRATIONS_DIR]);
    git(["-C", worktreePath, "commit", "-m", commitMessage]);
    // No force: a rejected non-fast-forward push means another worktree pushed
    // first, so re-run db:generate to rebuild on top of the new sequence.
    git(["-C", worktreePath, "push", "origin", "HEAD:main"]);
  } finally {
    git(["worktree", "remove", "--force", worktreePath]);
  }
}
