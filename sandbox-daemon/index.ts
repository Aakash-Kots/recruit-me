import { WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS } from "@/lib/constants/workbench";
import { WorkbenchBootstrapStage } from "@/lib/enums/workbench";
import { runBootstrap } from "./bootstrap/run-bootstrap.ts";
import { readDaemonEnv } from "./daemon-env.ts";
import { createHonoClient } from "./hono-client/hono-client.ts";
import { startLocalSocketServer } from "./ipc/local-socket-server.ts";
import { createTerminalChannel } from "./pty/terminal-channel.ts";
import { DAEMON_VERSION } from "./version.ts";
import { createBroadcaster } from "./ws/broadcast.ts";
import { startWorkbenchServer } from "./ws/server.ts";

// /////////////////////////////////////////////
/* Daemon */
// /////////////////////////////////////////////

const env = readDaemonEnv();
const broadcaster = createBroadcaster();
const client = createHonoClient(env);

// Listening before bootstrapping, so a browser that opened the workbench as the
// sandbox came up watches the clone rather than waiting for it in the dark.
// Constructed empty because the shells need worktree paths that only exist
// once bootstrap has settled, and the listener deliberately starts before it.
const terminals = createTerminalChannel({ broadcaster });
startWorkbenchServer({ env, broadcaster, terminals });
await startLocalSocketServer({ client });

// A failed heartbeat is not fatal: the box keeps working and the idle cron will
// pause it on the stale `last_active_at` that the missed beat leaves behind.
setInterval(() => {
  void client
    .sendHeartbeat({
      connectedClients: broadcaster.readConnectionCount(),
      runningTurns: 0,
      daemonVersion: DAEMON_VERSION,
    })
    .catch((error: unknown) => {
      console.error("[daemon] heartbeat failed", error);
    });
}, WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS);

const { stage, worktrees } = await runBootstrap({ client, broadcaster });

// Only on `Ready`: a failed bootstrap leaves worktree paths that were never
// created, and a shell spawned into one of them would fail at `chdir`.
if (stage === WorkbenchBootstrapStage.Ready)
  terminals.adoptWorktrees(worktrees);
