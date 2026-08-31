// Validate env before spawning Next so a missing var fails fast and loudly.
import "../../src/env";

const proc = Bun.spawn(["next", "dev", "--turbopack"], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});

process.on("SIGINT", () => proc.kill());
process.on("SIGTERM", () => proc.kill());

await proc.exited;
