import getPort, { portNumbers } from "get-port";
import { startWorkbenchApiTunnel } from "./tunnel-workbench-api";

// Launches the full local dev stack (Next.js frontend + Hono server + Inngest dev server + the
// GitHub webhook forwarder) on a coordinated set of free ports so multiple worktrees can run side
// by side without colliding.
// Reuses the per-process launchers (run-next.ts / run-server.ts) so env validation is inherited
// rather than duplicated.

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FRONTEND_PORT_START = 3000;
// The Hono port is derived as frontend + this offset (3001 -> 4001) so the two are easy to correlate.
const HONO_PORT_OFFSET = 1000;
const INNGEST_PORT_START = 8288;
const WEBHOOK_ROUTE_PATH = "/api/webhooks/github";
const PORT_SCAN_RANGE = 50;

// /////////////////////////////////////////////
/* Ports */
// /////////////////////////////////////////////

const frontendPort = process.env.PORT
  ? Number(process.env.PORT)
  : await getPort({
      port: portNumbers(FRONTEND_PORT_START, FRONTEND_PORT_START + PORT_SCAN_RANGE),
    });

const honoPortStart = frontendPort + HONO_PORT_OFFSET;
const honoPort = await getPort({
  port: portNumbers(honoPortStart, honoPortStart + PORT_SCAN_RANGE),
});

const inngestPort = await getPort({
  port: portNumbers(INNGEST_PORT_START, INNGEST_PORT_START + PORT_SCAN_RANGE),
});

const frontendUrl = `http://localhost:${frontendPort}`;
const apiUrl = `http://localhost:${honoPort}`;
const inngestUrl = `http://localhost:${inngestPort}`;

console.log(
  `[dev-stack] Frontend ${frontendUrl}  |  Hono ${apiUrl}  |  Inngest ${inngestUrl}`,
);

// /////////////////////////////////////////////
/* Processes */
// /////////////////////////////////////////////

// Bun lets an env var passed to a child win over that child's own .env, so these overrides point
// every URL at the ports this stack actually claimed instead of the fixed .env defaults.
// INNGEST_DEV pins the SDK's event/API base to the dev server we launched — without it the SDK
// defaults to :8288, so a port-scanned stack silently sends events to another worktree's instance.

// An explicit value always wins: a named tunnel or a deployed API is a better
// origin than a quick tunnel whose hostname changes on every restart. Started
// before the Hono server — cloudflared claims the URL from the port alone, so
// both processes can carry WORKBENCH_API_PUBLIC_URL from their first render (the
// Hono server renders the harness install script and needs the public origin).
const tunnel =
  process.env.WORKBENCH_API_PUBLIC_URL === undefined
    ? await startWorkbenchApiTunnel({ port: honoPort })
    : null;

// FRONTEND_URL is the Hono CORS origin, so it must track the frontend's scanned port too.
const serverProcess = Bun.spawn(["bun", "scripts/dev/run-server.ts"], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
  env: {
    ...process.env,
    PORT: String(honoPort),
    FRONTEND_URL: frontendUrl,
    INNGEST_DEV: inngestUrl,
    ...(tunnel === null ? {} : { WORKBENCH_API_PUBLIC_URL: tunnel.publicUrl }),
  },
});
const frontendProcess = Bun.spawn(["bun", "scripts/dev/run-next.ts"], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
  env: {
    ...process.env,
    PORT: String(frontendPort),
    NEXT_PUBLIC_API_URL: apiUrl,
    FRONTEND_URL: frontendUrl,
    INNGEST_DEV: inngestUrl,
    ...(tunnel === null ? {} : { WORKBENCH_API_PUBLIC_URL: tunnel.publicUrl }),
  },
});

// Skipped rather than failed when no smee channel is configured: everything except
// GitHub-driven ingestion works without it, and the forwarder exits 1 on a missing channel.
// --target is required here because the route lives on the port this stack just scanned.
const webhookProcess =
  process.env.GITHUB_APP_WEBHOOK_PROXY_URL === undefined
    ? null
    : Bun.spawn(
        [
          "bun",
          "scripts/dev/forward-github-webhooks.ts",
          `--target=${apiUrl}${WEBHOOK_ROUTE_PATH}`,
        ],
        {
          stdin: "inherit",
          stdout: "inherit",
          stderr: "inherit",
        },
      );

if (webhookProcess === null) {
  console.log(
    "[dev-stack] No GITHUB_APP_WEBHOOK_PROXY_URL, so GitHub webhooks are not being forwarded.",
  );
}

// --ignore-scripts=false lets the CLI's postinstall download its binary.
const inngestProcess = Bun.spawn(
  [
    "npx",
    "--ignore-scripts=false",
    "inngest-cli@latest",
    "dev",
    "-u",
    `${apiUrl}/api/inngest`,
    "-p",
    String(inngestPort),
  ],
  {
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  },
);

// /////////////////////////////////////////////
/* Shutdown */
// /////////////////////////////////////////////

const children = [frontendProcess, serverProcess, inngestProcess, webhookProcess].filter(
  (child) => child !== null,
);

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    child.kill(signal);
  }
  tunnel?.kill();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => shutdown(signal));
}

// The frontend is the primary process — when it exits, tear the rest down and mirror its code.
const exitCode = await frontendProcess.exited;
shutdown("SIGTERM");
process.exit(exitCode);
