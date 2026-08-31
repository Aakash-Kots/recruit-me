// Generate a Drizzle migration from schema.ts. Never hand-edit the output.
const proc = Bun.spawn(["bunx", "drizzle-kit", "generate"], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});

await proc.exited;
process.exit(proc.exitCode ?? 0);

export {};
