import { WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS } from "@/lib/constants/workbench";
import { runBootstrap } from "./bootstrap/run-bootstrap.ts";
import { readDaemonEnv } from "./daemon-env.ts";
import { createHonoClient } from "./hono-client/hono-client.ts";
import { startLocalSocketServer } from "./ipc/local-socket-server.ts";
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
startWorkbenchServer({ env, broadcaster });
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

await runBootstrap({ client, broadcaster });
