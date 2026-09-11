import { CommandExitError, Sandbox } from "e2b";
import { parseArgs } from "node:util";

// Prints the full, untruncated output of each step in the credential chain so a
// failing `git fetch` can be attributed to git, the helper, the socket, or Hono.

type Probe = {
  label: string;
  command: string;
};

const PROBES: Probe[] = [
  {
    label: "1. what is actually running",
    command: "ps aux | grep -v grep | grep -E 'bun|daemon' || echo 'NO DAEMON PROCESS'",
  },
  {
    label: "2. daemon HTTP port (the WS/health server)",
    command:
      "curl -s -m 5 -o /dev/null -w 'local daemon /health=%{http_code}\\n' http://localhost:49152/health",
  },
  {
    label: "3. the unix socket, with curl's real exit code",
    command:
      "out=$(curl -s -i -m 15 --unix-socket /home/user/.workbench/daemon.sock -X POST http://localhost/git-credentials); echo \"curl_exit=$?\"; echo \"$out\" | sed -E 's/(password=).*/\\1<redacted>/'",
  },
  {
    label: "4. daemon log, if the process left one",
    command:
      "ls -la /home/user/.workbench/ /home/user/daemon/; echo '--- log tail ---'; tail -60 /home/user/.workbench/daemon.log 2>&1 || echo 'NO LOG FILE'",
  },
  {
    label: "5. the daemon's env (only readable while it lives)",
    command:
      "pid=$(ps -eo pid,args | grep '[d]aemon/daemon.js' | awk '{print $1}' | head -1); echo \"pid=$pid\"; [ -n \"$pid\" ] && tr '\\0' '\\n' < /proc/$pid/environ | grep -E 'WORKBENCH_API_PUBLIC_URL|WORKBENCH_SANDBOX_ID' || echo 'daemon not running, env unavailable'",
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
console.log(`[debug] connected to ${sandboxId}\n`);

for (const probe of PROBES) {
  const result = await sandbox.commands
    .run(probe.command)
    .catch((error: unknown) =>
      error instanceof CommandExitError
        ? { stdout: error.stdout, stderr: error.stderr, exitCode: error.exitCode }
        : { stdout: "", stderr: String(error), exitCode: -1 },
    );

  console.log(`--- ${probe.label}  (exit ${result.exitCode})`);
  if (result.stdout.trim()) console.log(result.stdout.trimEnd());
  if (result.stderr.trim()) console.log(`[stderr] ${result.stderr.trimEnd()}`);
  console.log();
}
