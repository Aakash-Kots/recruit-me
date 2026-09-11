import { CommandExitError, Sandbox } from "e2b";
import { parseArgs } from "node:util";

// Read-only inspection of a live workbench sandbox: runs 03a's verification
// commands and prints a pass/fail line for each. Creates and kills nothing.

type Check = {
  label: string;
  command: string;
  /** Given stdout, decide whether the check passed. */
  assert: (stdout: string, exitCode: number) => boolean;
};

const CHECKS: Check[] = [
  {
    label: "credential helper + noreply identity",
    command:
      "git -C /home/user/repo config --list | grep -E 'credential\\.helper|user\\.(name|email)'",
    assert: (out) =>
      out.includes("credential.helper=workbench") &&
      out.includes("users.noreply.github.com"),
  },
  {
    label: "checked out on workbench/main",
    command: "git -C /home/user/repo branch --show-current",
    assert: (out) => out.trim() === "workbench/main",
  },
  {
    label: "worktrees materialized",
    command: "git -C /home/user/repo worktree list",
    assert: (out) => out.includes("/home/user/repo"),
  },
  {
    label: "reference-transaction hook installed 0755",
    command: "ls -l /home/user/repo/.git/hooks/reference-transaction",
    assert: (out) => out.startsWith("-rwxr-xr-x"),
  },
  {
    label: "credential helper on PATH",
    command: "command -v git-credential-workbench",
    assert: (out) => out.trim().length > 0,
  },
  {
    label: "daemon unix socket exists",
    command: "ls -l /home/user/.workbench/daemon.sock",
    assert: (out) => out.includes("daemon.sock"),
  },
  {
    label: "fetch succeeds without a prompt",
    command: "git -C /home/user/repo fetch --dry-run 2>&1 && echo FETCH_OK",
    assert: (out) => out.includes("FETCH_OK"),
  },
  {
    label: "NO installation token on disk",
    command: "grep -rl ghs_ /home/user 2>/dev/null; echo SCAN_DONE",
    assert: (out) => out.trim() === "SCAN_DONE",
  },
  {
    label: "NO workbench secrets in the candidate shell",
    command: "env | grep -c WORKBENCH || true",
    assert: (out) => out.trim() === "0",
  },
  {
    label: "daemon process running the bundle",
    command: "ps aux | grep -c '[d]aemon/daemon.js'",
    assert: (out) => Number(out.trim()) > 0,
  },
];

const { values } = parseArgs({
  options: { sandbox: { type: "string" } },
  strict: true,
});

const sandboxId = values.sandbox;
if (sandboxId === undefined) {
  const paginator = Sandbox.list();
  console.log("Pass --sandbox <id>. Live sandboxes:");
  while (paginator.hasNext) {
    for (const item of await paginator.nextItems()) {
      console.log(`  ${item.sandboxId}  ${item.templateId}`);
    }
  }
  process.exit(1);
}

const sandbox = await Sandbox.connect(sandboxId);
console.log(`[inspect] connected to ${sandboxId}\n`);

let failures = 0;

for (const check of CHECKS) {
  const result = await sandbox.commands
    .run(check.command)
    .catch((error: unknown) =>
      error instanceof CommandExitError
        ? { stdout: error.stdout, stderr: error.stderr, exitCode: error.exitCode }
        : { stdout: "", stderr: String(error), exitCode: -1 },
    );

  const passed = check.assert(result.stdout, result.exitCode);
  if (!passed) failures += 1;

  console.log(`${passed ? "PASS" : "FAIL"}  ${check.label}`);
  const detail = (result.stdout.trim() || result.stderr.trim()).split("\n");
  for (const line of detail.slice(0, 6)) console.log(`        ${line}`);
  console.log();
}

console.log(failures === 0 ? "All checks passed." : `${failures} check(s) failed.`);
