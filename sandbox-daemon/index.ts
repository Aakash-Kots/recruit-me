import { WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS } from "@/lib/constants/workbench";
import { WorkbenchBootstrapStage } from "@/lib/enums/workbench";
import { runBootstrap } from "./bootstrap/run-bootstrap.ts";
import { readDaemonEnv } from "./daemon-env.ts";
import { createFsChannel } from "./fs/fs-channel.ts";
import { createHonoClient } from "./hono-client/hono-client.ts";
import { startLocalSocketServer } from "./ipc/local-socket-server.ts";
import { createTerminalChannel } from "./pty/terminal-channel.ts";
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

// The submitted commit the box is pinned to, learned only when bootstrap settles.
// It is also the fs diff baseline: the follow-up shows what changed since submission.
let checkoutSha: string | null = null;

// Listening before bootstrapping, so a browser that opened the follow-up as the
// sandbox came up watches the clone rather than waiting for it in the dark.
// Constructed empty because the shell needs a worktree path that only exists
// once bootstrap has settled, and the listener deliberately starts before it.
const terminals = createTerminalChannel({ broadcaster });

const worktrees = createWorktreeManager({ broadcaster });
const fs = createFsChannel({
  broadcaster,
  readBaselineSha: () => checkoutSha,
  isDriver: worktrees.isDriver,
});

startWorkbenchServer({
  env,
  broadcaster,
  terminals,
  worktrees,
  fs,
  readCheckoutSha: () => checkoutSha,
});

// Before bootstrap, because the clone is the first thing that asks git's
// credential helper, which reaches the daemon only through this socket.
await startLocalSocketServer({ client });

// A failed heartbeat is not fatal: the box keeps working and the idle cron will
// pause it on the stale `last_active_at` that the missed beat leaves behind.
setInterval(() => {
  void client
    .sendHeartbeat({
      connectedClients: broadcaster.readConnectionCount(),
      daemonVersion: DAEMON_VERSION,
    })
    .catch((error: unknown) => {
      console.error("[daemon] heartbeat failed", error);
    });
}, WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS);

const outcome = await runBootstrap({ client, broadcaster });

// Only on `Ready`: a failed bootstrap leaves a worktree path that was never
// checked out, and a shell spawned into it would fail at `chdir`.
if (outcome.stage === WorkbenchBootstrapStage.Ready) {
  terminals.adoptWorktrees(outcome.worktrees);
  worktrees.adoptWorktrees(outcome.worktrees);
  fs.adoptWorktrees(outcome.worktrees);
  checkoutSha = outcome.checkoutSha;
}
