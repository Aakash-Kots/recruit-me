import {
  WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS,
  WORKBENCH_DAEMON_IDLE_PUSH_MS,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  SandboxPurpose,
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
import { createFsChannel } from "./fs/fs-channel.ts";
import { pushWorktreeBranches } from "./git/push-worktree-branches.ts";
import { createHonoClient } from "./hono-client/hono-client.ts";
import { startLocalSocketServer } from "./ipc/local-socket-server.ts";
import { createPortWatcher } from "./preview/port-watcher.ts";
import { createPreviewProxyManager } from "./preview/preview-proxy-manager.ts";
import { createTerminalChannel } from "./pty/terminal-channel.ts";
import { createIpcEventHandler } from "./telemetry/ipc-event-handler.ts";
import { createTelemetryForwarder } from "./telemetry/telemetry-forwarder.ts";
import { DAEMON_VERSION } from "./version.ts";
import {
  createWorktreeManager,
  type WorktreeManager,
} from "./worktree/worktree-manager.ts";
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

// The diff baseline every fs summary reads, learned only when bootstrap settles.
let baselineSha: string | null = null;

// Work until bootstrap says otherwise, so a work box's browser is never refused
// while the clone runs; a follow-up box learns its mode and pinned commit together.
let mode = SandboxPurpose.Work;
let checkoutSha: string | null = null;

// When the box last had a connected tab or a running turn, so the idle-push
// backstop knows the candidate has stepped away and their commits can be saved.
let lastActiveAt = Date.now();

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

// The fs channel and the worktree manager are mutually dependent: the channel
// gates writes on the page-driver seat the manager owns, and the manager adopts
// and closes the channel's worktrees. Both closures fire only after assignment.
const fs = createFsChannel({
  broadcaster,
  forwarder,
  supervisor,
  readBaselineSha: () => baselineSha,
  isDriver: (socket) => worktrees.isDriver(socket),
});

// Constructed before bootstrap like the terminals and supervisor: it reads no
// worktree paths until a materialize or the git-status feed the adopt arms.
const worktrees: WorktreeManager = createWorktreeManager({
  broadcaster,
  forwarder,
  terminals,
  supervisor,
  fs,
});

// Fronts each detected dev server with a Host-rewriting proxy so its forwarded
// preview clears the framework's host check; the watcher drives its lifecycle.
const previewProxies = createPreviewProxyManager();

// Reads the same `readyWorktrees` the idle push does, so a listener's cwd is
// attributed to a worktree; its scan loop stays idle until bootstrap starts it.
const portWatcher = createPortWatcher({
  broadcaster,
  forwarder,
  proxyManager: previewProxies,
  readWorktrees: () => readyWorktrees,
});
startWorkbenchServer({
  env,
  broadcaster,
  terminals,
  agents,
  worktrees,
  portWatcher,
  setupToken,
  fs,
  readMode: () => mode,
  readCheckoutSha: () => checkoutSha,
});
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
    portWatcher.stop();
    previewProxies.stop();
    void forwarder.stop().finally(() => process.exit(0));
  });
}

// A failed heartbeat is not fatal: the box keeps working and the idle cron will
// pause it on the stale `last_active_at` that the missed beat leaves behind.
setInterval(() => {
  const connectedClients = broadcaster.readConnectionCount();
  const runningTurns = supervisor.readRunningTurns();
  // A connected tab or a live turn is presence; its absence is what starts the
  // idle clock the push backstop reads.
  if (connectedClients > 0 || runningTurns > 0) lastActiveAt = Date.now();

  void client
    .sendHeartbeat({
      connectedClients,
      runningTurns,
      daemonVersion: DAEMON_VERSION,
    })
    .catch((error: unknown) => {
      console.error("[daemon] heartbeat failed", error);
    });
}, WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS);

// The backstop for a pause that never called `/prepare-pause` (an E2B timeout
// with no cron): once the candidate has been gone a while and no turn is
// running, push every branch so a snapshot cannot strand their commits.
setInterval(() => {
  if (mode === SandboxPurpose.FollowUp) return;
  if (supervisor.readRunningTurns() > 0) return;
  if (Date.now() - lastActiveAt < WORKBENCH_DAEMON_IDLE_PUSH_MS) return;
  // Reset first, so a slow push does not let the next tick fire a second one.
  lastActiveAt = Date.now();
  void pushWorktreeBranches(worktrees.readWorktrees()).catch(
    (error: unknown) => {
      console.error("[daemon] idle push failed", error);
    },
  );
}, WORKBENCH_DAEMON_IDLE_PUSH_MS);

const {
  stage,
  mode: bootstrapMode,
  worktrees: bootstrapWorktrees,
  baselineSha: bootstrapBaselineSha,
  checkoutSha: bootstrapCheckoutSha,
} = await runBootstrap({
  client,
  broadcaster,
});

// Before the stage gate: a follow-up box whose checkout failed must still refuse
// the agent and worktree commands it never supports.
mode = bootstrapMode;

// Only on `Ready`: a failed bootstrap leaves worktree paths that were never
// created, and a shell spawned into one of them would fail at `chdir`.
if (stage === WorkbenchBootstrapStage.Ready) {
  terminals.adoptWorktrees(bootstrapWorktrees);
  // No sessions ever run on a follow-up box, so the agent never learns its path.
  if (mode === SandboxPurpose.Work) supervisor.adoptWorktrees(bootstrapWorktrees);
  worktrees.adoptWorktrees(bootstrapWorktrees);
  fs.adoptWorktrees(bootstrapWorktrees);
  baselineSha = bootstrapBaselineSha;
  checkoutSha = bootstrapCheckoutSha;
  readyWorktrees = bootstrapWorktrees;
  // Only now are worktree paths on disk, so a listener's cwd can be attributed.
  portWatcher.start();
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
