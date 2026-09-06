// Generate a Drizzle migration from schema.ts. origin/main is merged in first so
// the new file extends one shared sequence, then published back to main for
// other worktrees. Never hand-edit the output.

import {
  discardGeneratedMigrations,
  findDestructiveMigration,
  listMigrationFiles,
  pullMainIntoBranch,
  pushMigrationsToMain,
} from "./migration-sync";

const allowDestructive = process.argv.includes("--allow-destructive");

pullMainIntoBranch();
const before = new Set(listMigrationFiles());

const proc = Bun.spawn(["bunx", "drizzle-kit", "generate"], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});
await proc.exited;
if (proc.exitCode) process.exit(proc.exitCode);

const created = listMigrationFiles().filter((file) => !before.has(file));
if (created.length === 0) {
  console.log("Schema unchanged — no new migration generated.");
  process.exit(0);
}

// Caught before the push, because publishing a drop to main hands every other
// worktree a migration that deletes tables their branch still needs.
const destructive = allowDestructive ? null : findDestructiveMigration(created);
if (destructive) {
  discardGeneratedMigrations();
  console.error(
    `${destructive} drops a table, type or column, so it was discarded rather than pushed to main.\n` +
      `Usually schema.ts is missing something another branch published. Re-run with --allow-destructive if the drop is intended.`,
  );
  process.exit(1);
}

const tags = created.map((file) => file.replace(/\.sql$/, "")).join(", ");
pushMigrationsToMain(`chore(db): add migration ${tags}`);
console.log(
  `Pushed ${tags} and schema.ts to origin/main. Commit schema.ts on your feature branch too.`,
);

export {};
