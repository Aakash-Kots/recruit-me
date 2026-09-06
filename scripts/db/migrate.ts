// Apply pending Drizzle migrations to the database (uses DATABASE_URL directly).
// The migrations folder is synced from origin/main first so every worktree
// applies the same shared sequence.

import { syncMigrationsFromMain } from "./migration-sync";

syncMigrationsFromMain();

const proc = Bun.spawn(["bunx", "drizzle-kit", "migrate"], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});

await proc.exited;
process.exit(proc.exitCode ?? 0);

export {};
