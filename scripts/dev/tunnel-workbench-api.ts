import { parseArgs } from "node:util";

// Publishes the local Hono server on a public HTTPS origin so an E2B sandbox can
// reach it. A sandbox runs on someone else's cloud, so WORKBENCH_API_PUBLIC_URL
// cannot be a localhost port: without a tunnel the daemon's very first call --
// GET /bootstrap, the one that names the repository -- never arrives.

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A running quick tunnel and the origin it publishes. */
export type WorkbenchApiTunnel = {
  publicUrl: string;
  exited: Promise<number>;
  kill: () => void;
};

type StartWorkbenchApiTunnelInput = {
  port: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DEFAULT_HONO_PORT = 4000;
const TUNNEL_URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
const TUNNEL_READY_TIMEOUT_MS = 45_000;

// /////////////////////////////////////////////
/* Tunnel */
// /////////////////////////////////////////////

// A quick tunnel needs no Cloudflare account and no DNS, at the cost of a fresh
// hostname on every start -- which is why the caller injects the URL rather than
// anyone writing it into .env.
/** Start a cloudflared quick tunnel in front of the local Hono server. */
export async function startWorkbenchApiTunnel({
  port,
}: StartWorkbenchApiTunnelInput): Promise<WorkbenchApiTunnel | null> {
  const origin = `http://localhost:${port}`;

  const tunnelProcess = (() => {
    try {
      return Bun.spawn(["cloudflared", "tunnel", "--url", origin], {
        stdin: "ignore",
        stdout: "ignore",
        stderr: "pipe",
      });
    } catch {
      return null;
    }
  })();

  if (tunnelProcess === null) {
    console.warn(
      "[tunnel] cloudflared is not installed, so sandboxes will not reach the API. Install it with `brew install cloudflared`.",
    );
    return null;
  }

  const reported = Promise.withResolvers<string | null>();

  // cloudflared logs for as long as it runs, so the pipe is drained for the
  // whole session: a full one would wedge the tunnel a few minutes in.
  void (async () => {
    const reader = tunnelProcess.stderr.getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    let isReported = false;

    let chunk = await reader.read();
    while (!chunk.done) {
      if (!isReported) {
        buffered += decoder.decode(chunk.value, { stream: true });
        const match = TUNNEL_URL_PATTERN.exec(buffered);
        if (match !== null) {
          isReported = true;
          reported.resolve(match[0]);
        }
      }

      chunk = await reader.read();
    }

    if (!isReported) reported.resolve(null);
  })();

  const publicUrl = await Promise.race([
    reported.promise,
    Bun.sleep(TUNNEL_READY_TIMEOUT_MS).then(() => null),
  ]);

  if (publicUrl === null) {
    console.warn("[tunnel] cloudflared reported no URL, so continuing without it.");
    tunnelProcess.kill();
    return null;
  }

  console.log(`[tunnel] ${publicUrl} -> ${origin}`);

  return {
    publicUrl,
    exited: tunnelProcess.exited,
    kill: () => tunnelProcess.kill(),
  };
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

if (import.meta.main) {
  const { values } = parseArgs({ options: { port: { type: "string" } } });
  const port = Number(values.port ?? process.env.PORT ?? DEFAULT_HONO_PORT);

  const tunnel = await startWorkbenchApiTunnel({ port });
  if (tunnel === null) process.exit(1);

  console.log(`[tunnel] Set WORKBENCH_API_PUBLIC_URL=${tunnel.publicUrl}`);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => tunnel.kill());
  }

  process.exit(await tunnel.exited);
}
