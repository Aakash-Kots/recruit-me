import { CommandExitError, Sandbox } from "e2b";
import { parseArgs } from "node:util";

// Answers one question: does a background command started exactly the way the
// provider starts the daemon survive the caller dropping its handle? Also looks
// for the other silent killer, an OOM kill, which leaves no log either.

const PROBE_SECONDS = 25;

async function run(sandbox: Sandbox, command: string): Promise<string> {
  const result = await sandbox.commands
    .run(command)
    .catch((error: unknown) =>
      error instanceof CommandExitError
        ? { stdout: error.stdout, stderr: error.stderr }
        : { stdout: "", stderr: String(error) },
    );
  return (result.stdout + result.stderr).trimEnd();
}

const { values } = parseArgs({
  options: { sandbox: { type: "string" } },
  strict: true,
});

if (values.sandbox === undefined) {
  console.error("Pass --sandbox <id>.");
  process.exit(1);
}

const sandbox = await Sandbox.connect(values.sandbox);
console.log(`[lifetime] connected to ${values.sandbox}\n`);

console.log("--- memory limits and OOM counters");
console.log(
  await run(
    sandbox,
    "cat /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.peak 2>/dev/null; echo '--- memory.events'; cat /sys/fs/cgroup/memory.events 2>/dev/null; echo '--- dmesg'; dmesg 2>/dev/null | grep -i -E 'oom|killed process' | tail -5 || echo 'dmesg unavailable'",
  ),
);

console.log("\n--- what envd thinks is running");
for (const process of await sandbox.commands.list()) {
  console.log(`  pid=${process.pid} ${process.cmd} ${process.args.join(" ")}`);
}

// Started exactly as startDaemon starts the daemon: background, handle dropped.
console.log(`\n--- starting a canary, then waiting ${PROBE_SECONDS}s`);
await run(sandbox, "rm -f /tmp/canary.log");
await sandbox.commands.run(
  "while true; do date +%s >> /tmp/canary.log; sleep 2; done",
  { background: true },
);

console.log(await run(sandbox, "sleep 3; wc -l < /tmp/canary.log"), "lines after 3s");
await Bun.sleep(PROBE_SECONDS * 1000);

const lines = await run(sandbox, "wc -l < /tmp/canary.log; echo '--- last'; tail -1 /tmp/canary.log");
console.log(lines, `<- lines after ${PROBE_SECONDS}s`);
console.log(
  "\nIf the count stopped growing, envd reaps background commands when the caller drops the handle.",
);
