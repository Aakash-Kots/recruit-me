import { Sandbox } from "e2b";
import { parseArgs } from "node:util";

// Tests the assumption the provider's `resume` rests on: that a paused sandbox
// restores its running processes. The still-running canary is the subject.

const SETTLE_SECONDS = 10;

async function readCanary(sandbox: Sandbox): Promise<string> {
  const result = await sandbox.commands.run(
    "wc -l < /tmp/canary.log; ps -eo args | grep -c '[c]anary\\|[s]leep 2' || true",
  );
  return result.stdout.trim().split("\n").join(" lines, matching processes: ");
}

const { values } = parseArgs({
  options: { sandbox: { type: "string" } },
  strict: true,
});

const sandboxId = values.sandbox;
if (sandboxId === undefined) {
  console.error("Pass --sandbox <id>.");
  process.exit(1);
}

const before = await Sandbox.connect(sandboxId);
console.log(`state: ${(await Sandbox.getInfo(sandboxId)).state}`);
console.log(`canary before pause: ${await readCanary(before)}`);

console.log("\npausing…");
await Sandbox.pause(sandboxId);
console.log(`state: ${(await Sandbox.getInfo(sandboxId)).state}`);

console.log("\nresuming by connecting…");
const after = await Sandbox.connect(sandboxId);
console.log(`state: ${(await Sandbox.getInfo(sandboxId)).state}`);

await Bun.sleep(SETTLE_SECONDS * 1000);
console.log(`canary after resume: ${await readCanary(after)}`);
console.log(
  "\nIf the line count stopped advancing, resume does NOT restore processes,\nand every paused workbench comes back with a dead daemon.",
);
