import { WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS } from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  WorkbenchBootstrapStage,
} from "@/lib/enums/workbench";
import type { WorkbenchWorktree } from "@/lib/schemas";
import { createAgentChannel } from "./agent/agent-channel.ts";
import { createAgentSessionSupervisor } from "./agent/agent-session-supervisor.ts";
import { createClaudeCodeAgentProvider } from "./agent/claude-code-agent-provider.ts";
import { createCredentialStore } from "./agent-credential/credential-store.ts";
import { createSetupTokenFlow } from "./agent-credential/setup-token-flow.ts";
import { runBootstrap } from "./bootstrap/run-bootstrap.ts";
import { readDaemonEnv } from "./daemon-env.ts";
import { createHonoClient } from "./hono-client/hono-client.ts";
import { startLocalSocketServer } from "./ipc/local-socket-server.ts";
import { createTerminalChannel } from "./pty/terminal-channel.ts";
import { createIpcEventHandler } from "./telemetry/ipc-event-handler.ts";
import { createTelemetryForwarder } from "./telemetry/telemetry-forwarder.ts";
import { DAEMON_VERSION } from "./version.ts";
import { createWorktreeManager } from "./worktree/worktree-manager.ts";
import { createBroadcaster } from "./ws/broadcast.ts";
import { startWorkbenchServer } from "./ws/server.ts";

// /////////////////////////////////////////////
/* Daemon */
// /////////////////////////////////////////////

const env = readDaemonEnv();
const broadcaster = createBroadcaster();
const client = createHonoClient(env);
const forwarder = createTelemetryForwarder({ client });

// Seeded from the injected token when a sealed row was found at open; the
// setup-token flow overwrites it once the candidate connects a fresh one.
const credentialStore = createCredentialStore(env.agentToken);
const setupToken = createSetupTokenFlow({
  broadcaster,
  client,
  forwarder,
  credentialStore,
});

// A push needs a repository, so nothing reads this before bootstrap sets it.
let readyWorktrees: readonly WorkbenchWorktree[] = [];

// Listening before bootstrapping, so a browser that opened the workbench as the
// sandbox came up watches the clone rather than waiting for it in the dark.
// Constructed empty because the shells need worktree paths that only exist
// once bootstrap has settled, and the listener deliberately starts before it.
const terminals = createTerminalChannel({ broadcaster });

// The supervisor spawns a Claude process per session on the first prompt, so it
// too can be constructed before bootstrap: no worktree paths are read until then.
const supervisor = createAgentSessionSupervisor({
  broadcaster,
  client,
  forwarder,
  credentialStore,
  provider: createClaudeCodeAgentProvider(),
});
const agents = createAgentChannel({ supervisor });

// Constructed before bootstrap like the terminals and supervisor: it reads no
// worktree paths until a materialize or the git-status feed the adopt arms.
const worktrees = createWorktreeManager({
  broadcaster,
  forwarder,
  terminals,
  supervisor,
});
startWorkbenchServer({ env, broadcaster, terminals, agents, worktrees, setupToken });
await startLocalSocketServer({
  client,
  onIpcEvent: createIpcEventHandler({
    forwarder,
    readWorktrees: () => readyWorktrees,
  }),
});

// A graceful stop is the last chance to send what the queue still holds. The
// drain gives up on the first unaccepted batch, so a dead API cannot hang exit.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    void forwarder.stop().finally(() => process.exit(0));
  });
}

// A failed heartbeat is not fatal: the box keeps working and the idle cron will
// pause it on the stale `last_active_at` that the missed beat leaves behind.
setInterval(() => {
  void client
    .sendHeartbeat({
      connectedClients: broadcaster.readConnectionCount(),
      runningTurns: supervisor.readRunningTurns(),
      daemonVersion: DAEMON_VERSION,
    })
    .catch((error: unknown) => {
      console.error("[daemon] heartbeat failed", error);
    });
}, WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS);

const { stage, worktrees: bootstrapWorktrees } = await runBootstrap({
  client,
  broadcaster,
});

// Only on `Ready`: a failed bootstrap leaves worktree paths that were never
// created, and a shell spawned into one of them would fail at `chdir`.
if (stage === WorkbenchBootstrapStage.Ready) {
  terminals.adoptWorktrees(bootstrapWorktrees);
  supervisor.adoptWorktrees(bootstrapWorktrees);
  worktrees.adoptWorktrees(bootstrapWorktrees);
  readyWorktrees = bootstrapWorktrees;
}

// Measured from process start, so a slow clone shows up as a slow boot.
forwarder.track({
  kind: AssessmentSessionEventKind.SandboxBooted,
  worktreeId: null,
  agentSessionId: null,
  payload: {
    daemonVersion: DAEMON_VERSION,
    bootMs: Math.round(performance.now()),
    stage,
  },
});
