// Keep every worktree on a single, shared Drizzle migration sequence: merge
// origin/main into the branch before generating, so schema.ts and the
// migrations folder advance together, then publish both back to main.

import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MIGRATIONS_DIR = "src/server/db/migrations";
const SCHEMA_FILE = "src/server/db/schema.ts";
const MAIN_REF = "origin/main";

// The only paths a published commit may touch. Everything else on main belongs
// to whoever merged it, and a generate run has no business rewriting it.
const PUBLISHABLE_PATHS = [MIGRATIONS_DIR, SCHEMA_FILE];

// Drizzle emits these when schema.ts lacks something the snapshot has, which on
// a shared sequence nearly always means a stale branch rather than an intent.
const DESTRUCTIVE_SQL_PATTERN = /\bDROP\s+(TABLE|TYPE|COLUMN)\b/i;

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

/** Run a git command quietly, reporting whether it worked and what it said. */
function tryGit(args: string[]): {
  success: boolean;
  stdout: string;
  stderr: string;
} {
  const result = Bun.spawnSync(["git", ...args], {
    stdin: "inherit",
    stdout: "pipe",
    stderr: "pipe",
  });

  return {
    success: result.success,
    stdout: result.stdout.toString().trim(),
    stderr: result.stderr.toString().trim(),
  };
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

// Checking out migrations/ from main while schema.ts stayed on the branch was
// the original bug: drizzle read the difference as deletions and generated DROP
// TABLE for everything main had added. Moving both together is the fix.
/** Merge origin/main into the current branch so schema and migrations agree. */
export function pullMainIntoBranch(): void {
  git(["fetch", "origin", "main"]);

  const merge = tryGit(["merge", "--no-edit", MAIN_REF]);
  if (merge.success) return;

  // A conflicted merge must never reach drizzle-kit, which would happily
  // generate a migration from a schema.ts full of conflict markers.
  if (tryGit(["rev-parse", "--verify", "MERGE_HEAD"]).success) {
    git(["merge", "--abort"]);
  }

  throw new Error(
    `Could not merge ${MAIN_REF}, so the migration sequence cannot be extended safely.\n` +
      `Commit or stash your changes, merge ${MAIN_REF} by hand, then re-run.\n\n${merge.stderr}`,
  );
}

// db:migrate has no schema.ts to keep in step, so the cheap checkout is still
// the right tool there.
/** Replace the local migrations folder with origin/main's canonical copy. */
export function syncMigrationsFromMain(): void {
  git(["fetch", "origin", "main"]);
  rmSync(MIGRATIONS_DIR, { recursive: true, force: true });
  git(["checkout", MAIN_REF, "--", MIGRATIONS_DIR]);
  // Leave changes unstaged so `git status` shows an intuitive diff against the branch.
  git(["reset", "--quiet", "--", MIGRATIONS_DIR]);
}

/** The first generated migration that drops something, or null if none do. */
export function findDestructiveMigration(createdFiles: string[]): string | null {
  return (
    createdFiles.find((file) =>
      DESTRUCTIVE_SQL_PATTERN.test(
        readFileSync(join(MIGRATIONS_DIR, file), "utf8"),
      ),
    ) ?? null
  );
}

// Undone here rather than left for the user: a rejected migration abandoned on
// disk is picked up by the next db:migrate as though it had been approved.
/** Restore the migrations folder to its committed state, discarding generated files. */
export function discardGeneratedMigrations(): void {
  git(["checkout", "--", MIGRATIONS_DIR]);
  git(["clean", "-fdq", MIGRATIONS_DIR]);
}

// A worktree built on a stale MAIN_REF carries stale copies of every file main
// has changed since, and committing there silently reverts them. This is not
// hypothetical: 8569dc2 reverted four enum files that way and broke main's
// typecheck. Fetching first, then refusing to push a commit that touches
// anything outside PUBLISHABLE_PATHS, closes both halves of that failure.
/** Publish the current migrations folder and schema.ts to origin/main via a throwaway worktree. */
export function pushMigrationsToMain(commitMessage: string): void {
  git(["fetch", "origin", "main"]);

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
    git(["-C", worktreePath, "add", ...PUBLISHABLE_PATHS]);
    git(["-C", worktreePath, "commit", "-m", commitMessage]);

    const changed = tryGit([
      "-C",
      worktreePath,
      "diff",
      "--name-only",
      MAIN_REF,
      "HEAD",
    ]);
    const strays = changed.stdout
      .split("\n")
      .filter((path) => path.length > 0)
      .filter((path) => !PUBLISHABLE_PATHS.some((allowed) => path.startsWith(allowed)));
    if (strays.length > 0) {
      throw new Error(
        `Refusing to push: the commit would also change ${strays.join(", ")}.\n` +
          `This means the worktree was built on an out-of-date ${MAIN_REF}, so pushing would revert those files.`,
      );
    }

    // No force: a rejected non-fast-forward push means another worktree pushed
    // first, so re-run db:generate to rebuild on top of the new sequence.
    git(["-C", worktreePath, "push", "origin", "HEAD:main"]);
  } finally {
    git(["worktree", "remove", "--force", worktreePath]);
  }
}
