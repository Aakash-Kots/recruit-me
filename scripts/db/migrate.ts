// Apply pending Drizzle migrations to the database (uses DATABASE_URL directly).
const proc = Bun.spawn(["bunx", "drizzle-kit", "migrate"], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});

await proc.exited;
process.exit(proc.exitCode ?? 0);

export {};
