// Validate env before spawning Next so a missing var fails fast and loudly.
import "../../src/env";

const proc = Bun.spawn(["next", "dev", "--turbopack"], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});

process.on("SIGINT", () => proc.kill());
process.on("SIGTERM", () => proc.kill());

// Mirror Next's exit code so a crash surfaces to the dev stack supervisor rather than reading as success.
process.exit(await proc.exited);
