import { Hono } from "hono";
import { websocket } from "hono/bun";
import { cors } from "hono/cors";
import { serve as serveInngest } from "inngest/hono";
import { AI_KEY_PROXY_PATH } from "@/lib/constants/ai-keys";
import { ASSESSMENT_ACTIVITY_STREAM_ROUTE_PREFIX } from "@/lib/constants/assessment-activity";
import {
  COPILOT_WS_PING_INTERVAL_MS,
  COPILOT_WS_PONG_TIMEOUT_MS,
} from "@/lib/constants/copilot";
import {
  WORKSPACE_MCP_PATH,
  WORKSPACE_MCP_PROTECTED_RESOURCE_PATH,
} from "@/lib/constants/workspace-mcp";
import { inngest, functions } from "../workers/workflows/functions";
import { requestLogger } from "./middleware/logger";
import { aiKeyProxyRoutes } from "./routes/ai-key-proxy";
import { assessmentActivityStreamRoutes } from "./routes/assessment-activity-stream";
import { copilotWsRoutes } from "./routes/copilot-ws";
import { evalModelProxyRoutes } from "./routes/eval-model-proxy";
import { githubWebhookRoutes } from "./routes/github-webhooks";
import { harnessRoutes } from "./routes/harness";
import { simulationCallWsRoutes } from "./routes/simulation-call-ws";
import { workbenchDaemonRoutes } from "./routes/workbench-daemon";
import { workspaceMcpRoutes } from "./routes/workspace-mcp";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PORT = Number(process.env.PORT ?? 4000);
const FRONTEND_URL = process.env.FRONTEND_URL ?? "http://localhost:3000";

// Bun sends its own pings on this cadence and drops a socket that misses a pong,
// so a copilot socket survives a quiet tool turn but a dead tab is reaped.
const COPILOT_SOCKET_IDLE_TIMEOUT_SECONDS = Math.ceil(
  (COPILOT_WS_PING_INTERVAL_MS + COPILOT_WS_PONG_TIMEOUT_MS) / 1000,
);

// MCP hosts can run in a browser and authenticate by bearer token, never a cookie,
// so any origin may call; the challenge and session headers must be readable.
const workspaceMcpCors = cors({
  origin: "*",
  allowHeaders: [
    "Authorization",
    "Content-Type",
    "Mcp-Session-Id",
    "Mcp-Protocol-Version",
  ],
  exposeHeaders: ["WWW-Authenticate", "Mcp-Session-Id"],
});

// /////////////////////////////////////////////
/* App */
// /////////////////////////////////////////////

const app = new Hono();

app.use(requestLogger);
app.use(
  "/api/*",
  cors({
    origin: [FRONTEND_URL],
    credentials: true,
  }),
);

app.use(WORKSPACE_MCP_PATH, workspaceMcpCors);
app.use(`${WORKSPACE_MCP_PROTECTED_RESOURCE_PATH}/*`, workspaceMcpCors);
app.use(WORKSPACE_MCP_PROTECTED_RESOURCE_PATH, workspaceMcpCors);

// Health probe — extend with DB/Redis pings once those are load-bearing.
app.get("/health", (c) => c.json({ status: "ok" }));

app.route("/api/webhooks/github", githubWebhookRoutes);
app.route("/api/workbench/daemon", workbenchDaemonRoutes);
app.route("/api/harness", harnessRoutes);
app.route("/api/evals/model", evalModelProxyRoutes);
app.route("/api/copilot", copilotWsRoutes);
app.route("/api/simulations", simulationCallWsRoutes);
app.route(
  ASSESSMENT_ACTIVITY_STREAM_ROUTE_PREFIX,
  assessmentActivityStreamRoutes,
);
app.route(AI_KEY_PROXY_PATH, aiKeyProxyRoutes);
app.route("/", workspaceMcpRoutes);

// Inngest serve handler. Functions are registered from the flat registry.
app.on(
  ["GET", "POST", "PUT"],
  "/api/inngest",
  serveInngest({ client: inngest, functions: [...functions] }),
);

app.onError((err, c) => {
  console.error(
    `[server] Unhandled error on ${c.req.method} ${c.req.path}:`,
    err,
  );
  return c.json(
    { error: { code: "INTERNAL_ERROR", message: "Internal server error" } },
    500,
  );
});

// /////////////////////////////////////////////
/* Export */
// /////////////////////////////////////////////

/** Type of the Hono app, for the end-to-end typed RPC client (hc<AppType>). */
export type AppType = typeof app;

const server = {
  port: PORT,
  fetch: app.fetch,
  idleTimeout: 0,
  websocket: { ...websocket, idleTimeout: COPILOT_SOCKET_IDLE_TIMEOUT_SECONDS },
};

export default server;
