// Generate a Drizzle migration from schema.ts. The migrations folder is synced
// from origin/main first so the new file gets the next number in one shared
// sequence, then published back to main for other worktrees. Never hand-edit output.

import {
  listMigrationFiles,
  pushMigrationsToMain,
  syncMigrationsFromMain,
} from "./migration-sync";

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
  `Pushed ${tags} and schema.ts to origin/main. Commit schema.ts on your feature branch too.`,
);

export {};
