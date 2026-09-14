import {
  WORKBENCH_PREPARE_PAUSE_PATH,
  WORKBENCH_WS_CLOSE_HEARTBEAT_TIMEOUT,
  WORKBENCH_WS_PING_INTERVAL_MS,
  WORKBENCH_WS_PONG_TIMEOUT_MS,
} from "@/lib/constants/workbench";
import type { Server } from "bun";
import type { AgentChannel } from "../agent/agent-channel.ts";
import type { SetupTokenFlow } from "../agent-credential/setup-token-flow.ts";
import type { DaemonEnv } from "../daemon-env.ts";
import type { FsChannel } from "../fs/fs-channel.ts";
import { handlePreparePause } from "../http/prepare-pause.ts";
import type { PortWatcher } from "../preview/port-watcher.ts";
import type { TerminalChannel } from "../pty/terminal-channel.ts";
import type { WorktreeManager } from "../worktree/worktree-manager.ts";
import { DAEMON_VERSION } from "../version.ts";
import { authenticateUpgrade } from "./authenticate-upgrade.ts";
import type { Broadcaster } from "./broadcast.ts";
import { routeClientFrame } from "./channel-router.ts";
import type { WorkbenchSocketData } from "./connection.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartWorkbenchServerInput = {
  env: DaemonEnv;
  broadcaster: Broadcaster;
  terminals: TerminalChannel;
  agents: AgentChannel;
  worktrees: WorktreeManager;
  portWatcher: PortWatcher;
  setupToken: SetupTokenFlow;
  fs: FsChannel;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SOCKET_PATH = "/ws";
const HEALTH_PATH = "/health";

// /////////////////////////////////////////////
/* Server */
// /////////////////////////////////////////////

// Every ping is also the liveness check for the previous one: a socket whose
// last pong is older than one interval plus the grace period is already gone.
/** Start the daemon's public listener: the WebSocket upgrade and the health probe. */
export function startWorkbenchServer({
  env,
  broadcaster,
  terminals,
  agents,
  worktrees,
  portWatcher,
  setupToken,
  fs,
}: StartWorkbenchServerInput): Server<WorkbenchSocketData> {
  const server = Bun.serve<WorkbenchSocketData>({
    port: env.port,

    async fetch(request, listener) {
      const { pathname } = new URL(request.url);

      if (request.method === "GET" && pathname === HEALTH_PATH) {
        return Response.json({ data: { daemonVersion: DAEMON_VERSION } });
      }

      if (request.method === "POST" && pathname === WORKBENCH_PREPARE_PAUSE_PATH) {
        return handlePreparePause({ request, env, worktrees });
      }

      if (pathname !== SOCKET_PATH) {
        return Response.json({ error: { message: "Not found" } }, { status: 404 });
      }

      // Upgraded even when the token is bad: a refused upgrade reaches the
      // browser as a bare error, and 4401 must be told apart from 4403.
      const data = await authenticateUpgrade({ request, env });
      if (listener.upgrade(request, { data })) return undefined;

      return Response.json(
        { error: { message: "Expected a WebSocket upgrade" } },
        { status: 426 },
      );
    },

    websocket: {
      open(socket) {
        if (socket.data.closeCode !== null) {
          socket.close(socket.data.closeCode, socket.data.closeReason);
          return;
        }

        broadcaster.register(socket);
      },

      message(socket, message) {
        if (socket.data.closeCode !== null) return;

        routeClientFrame({
          socket,
          raw: typeof message === "string" ? message : message.toString(),
          broadcaster,
          terminals,
          agents,
          worktrees,
          portWatcher,
          setupToken,
          fs,
        });
      },

      pong(socket) {
        socket.data.lastPongAt = Date.now();
      },

      close(socket) {
        worktrees.handleSocketClose(socket);
        broadcaster.unregister(socket);
      },
    },
  });

  setInterval(() => {
    const deadline =
      Date.now() - WORKBENCH_WS_PING_INTERVAL_MS - WORKBENCH_WS_PONG_TIMEOUT_MS;

    for (const socket of broadcaster.readConnections()) {
      if (socket.data.lastPongAt < deadline) {
        socket.close(WORKBENCH_WS_CLOSE_HEARTBEAT_TIMEOUT, "No pong received");
        continue;
      }

      socket.ping();
    }
  }, WORKBENCH_WS_PING_INTERVAL_MS);

  return server;
}
