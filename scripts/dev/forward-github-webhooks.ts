// Validate env before starting so a missing var fails fast, and to read the typed proxy URL.
import { parseArgs } from "node:util";
import { env } from "../../src/env";

// Forwards the development GitHub App's webhooks from a smee.io channel to the local Hono route.
// The App's Webhook URL is a smee channel because GitHub cannot reach localhost; smee relays each
// delivery's X-Hub-Signature-256, X-GitHub-Event and X-GitHub-Delivery headers verbatim, so the
// route's signature check runs unchanged. `gh webhook forward` cannot replace this: it creates a
// repository webhook with its own secret, so installation events never arrive and signatures 401.

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WEBHOOK_ROUTE_PATH = "/api/webhooks/github";
const DEFAULT_HONO_PORT = 4000;

// /////////////////////////////////////////////
/* Args */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    target: { type: "string" },
  },
});

// The smee channel: --url wins, else the typed env var set as the App's Webhook URL.
const smeeUrl = values.url ?? env.GITHUB_APP_WEBHOOK_PROXY_URL;

if (!smeeUrl) {
  console.error(
    "[webhooks] No smee channel. Pass --url=https://smee.io/<channel> or set GITHUB_APP_WEBHOOK_PROXY_URL.",
  );
  process.exit(1);
}

// --target wins, else the standalone Hono port. `bun run all` scans ports, so pass --target there.
const target =
  values.target ??
  `http://localhost:${process.env.PORT ?? DEFAULT_HONO_PORT}${WEBHOOK_ROUTE_PATH}`;

// /////////////////////////////////////////////
/* Process */
// /////////////////////////////////////////////

console.log(`[webhooks] Forwarding ${smeeUrl} -> ${target}`);

// --yes so an uninstalled smee-client is fetched without an interactive prompt, mirroring inngest:dev.
const proc = Bun.spawn(
  ["npx", "--yes", "smee-client", "--url", smeeUrl, "--target", target],
  {
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  },
);

process.on("SIGINT", () => proc.kill());
process.on("SIGTERM", () => proc.kill());

process.exit(await proc.exited);
