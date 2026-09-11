import { WORKBENCH_DAEMON_SOCKET_PATH } from "@/lib/constants/workbench";
import { daemonIpcEventSchema, type DaemonIpcEvent } from "@/lib/schemas";
import type { Server } from "bun";
import { mkdir, rm } from "node:fs/promises";
import { dirname } from "node:path";
import type { HonoClient } from "../hono-client/hono-client.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartLocalSocketServerInput = {
  client: HonoClient;
  /** Handed each hook report once it is acknowledged; must not block. */
  onIpcEvent: (ipcEvent: DaemonIpcEvent) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const GIT_CREDENTIALS_PATH = "/git-credentials";
const EVENTS_PATH = "/events";

// /////////////////////////////////////////////
/* Server */
// /////////////////////////////////////////////

// A Unix socket rather than a port: the daemon's HTTP port is forwarded to the
// public internet by E2B, and everything here is reachable without a token.
/** Start the daemon's in-sandbox socket, the only thing the candidate's git talks to. */
export async function startLocalSocketServer({
  client,
  onIpcEvent,
}: StartLocalSocketServerInput): Promise<Server<undefined>> {
  await mkdir(dirname(WORKBENCH_DAEMON_SOCKET_PATH), { recursive: true });
  await rm(WORKBENCH_DAEMON_SOCKET_PATH, { force: true });

  return Bun.serve({
    unix: WORKBENCH_DAEMON_SOCKET_PATH,

    async fetch(request) {
      const { pathname } = new URL(request.url);

      if (request.method === "POST" && pathname === GIT_CREDENTIALS_PATH) {
        // The repository is whatever the daemon's own bearer token resolves to,
        // so what git asked for cannot widen the token it is handed.
        const credentials = await client.mintGitCredentials();

        return new Response(
          `username=${credentials.username}\npassword=${credentials.password}\n`,
          { headers: { "Content-Type": "text/plain" } },
        );
      }

      // The handler only queues and never awaits: the git hook runs inside the
      // candidate's push, which must never wait on the daemon's own reporting.
      if (request.method === "POST" && pathname === EVENTS_PATH) {
        const parsed = daemonIpcEventSchema.safeParse(
          await request.json().catch(() => null),
        );
        if (!parsed.success) return new Response(null, { status: 400 });

        onIpcEvent(parsed.data);
        return new Response(null, { status: 204 });
      }

      return new Response(null, { status: 404 });
    },
  });
}
