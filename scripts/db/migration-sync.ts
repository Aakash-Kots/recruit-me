// Keep every worktree on a single, shared Drizzle migration sequence by syncing
// the migrations folder from origin/main and publishing new migrations — plus the
// schema.ts they were generated from — back to it.

import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MIGRATIONS_DIR = "src/server/db/migrations";
const SCHEMA_FILE = "src/server/db/schema.ts";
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

/**
 * Throw unless HEAD already contains origin/main's latest schema.ts commit.
 * Generating from a branch that lacks it diffs a stale schema against main's
 * snapshot, emitting a migration that silently reverts another branch's schema.
 */
export function assertSchemaMergedFromMain(): void {
  git(["fetch", "origin", "main"]);
  const latest = Bun.spawnSync([
    "git",
    "log",
    "-1",
    "--format=%H",
    MAIN_REF,
    "--",
    SCHEMA_FILE,
  ]);
  const latestSha = latest.stdout.toString().trim();
  if (!latest.success || !latestSha) {
    throw new Error(
      `Could not find the latest ${SCHEMA_FILE} commit on ${MAIN_REF}`,
    );
  }

  const merged = Bun.spawnSync([
    "git",
    "merge-base",
    "--is-ancestor",
    latestSha,
    "HEAD",
  ]);
  if (merged.exitCode === 0) return;
  if (merged.exitCode !== 1) {
    throw new Error(
      `git merge-base --is-ancestor failed (exit ${merged.exitCode})`,
    );
  }
  throw new Error(
    [
      `This branch has not merged ${MAIN_REF}'s latest ${SCHEMA_FILE} (${latestSha.slice(0, 7)}).`,
      "Generating now would revert schema changes other branches already migrated.",
      `Commit your schema.ts edits, discard any untracked files under ${MIGRATIONS_DIR},`,
      `run \`git merge ${MAIN_REF}\`, resolve schema.ts keeping both sides, then re-run db:generate.`,
    ].join("\n"),
  );
}

/** Replace the local migrations folder with origin/main's canonical copy. */
export function syncMigrationsFromMain(): void {
  git(["fetch", "origin", "main"]);
  rmSync(MIGRATIONS_DIR, { recursive: true, force: true });
  git(["checkout", MAIN_REF, "--", MIGRATIONS_DIR]);
  // Leave changes unstaged so `git status` shows an intuitive diff against the branch.
  git(["reset", "--quiet", "--", MIGRATIONS_DIR]);
}

/** Publish the current migrations folder and schema.ts to origin/main via a throwaway worktree. */
export function pushMigrationsToMain(commitMessage: string): void {
  const worktreePath = mkdtempSync(join(tmpdir(), "rm-migrations-"));
  try {
    git(["worktree", "add", "--detach", worktreePath, MAIN_REF]);
    const target = join(worktreePath, MIGRATIONS_DIR);
    rmSync(target, { recursive: true, force: true });
    cpSync(MIGRATIONS_DIR, target, { recursive: true });
    // Publish schema.ts alongside its migrations so main's schema always matches
    // the sequence; otherwise db:generate on main would emit a reverse migration.
    const schemaTarget = join(worktreePath, SCHEMA_FILE);
    rmSync(schemaTarget, { force: true });
    cpSync(SCHEMA_FILE, schemaTarget);
    git(["-C", worktreePath, "add", MIGRATIONS_DIR, SCHEMA_FILE]);
    git(["-C", worktreePath, "commit", "-m", commitMessage]);
    // No force: a rejected non-fast-forward push means another worktree pushed
    // first, so re-run db:generate to rebuild on top of the new sequence.
    git(["-C", worktreePath, "push", "origin", "HEAD:main"]);
  } finally {
    git(["worktree", "remove", "--force", worktreePath]);
  }
}
