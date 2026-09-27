// Generate a Drizzle migration from schema.ts. Refuses to run until the branch has
// merged origin/main's latest schema.ts, then syncs the migrations folder from main
// so the new file gets the next number in one shared sequence, and publishes it back
// to main for other worktrees. Never hand-edit output.

import {
  assertSchemaMergedFromMain,
  listMigrationFiles,
  pushMigrationsToMain,
  syncMigrationsFromMain,
} from "./migration-sync";

assertSchemaMergedFromMain();
syncMigrationsFromMain();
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

const tags = created.map((file) => file.replace(/\.sql$/, "")).join(", ");
pushMigrationsToMain(`chore(db): add migration ${tags}`);
console.log(
  `Pushed ${tags} and schema.ts to origin/main. Commit schema.ts on your feature branch, then merge origin/main before the next db:generate.`,
);

export {};
