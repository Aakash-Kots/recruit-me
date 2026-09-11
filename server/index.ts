import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve as serveInngest } from "inngest/hono";
import { inngest, functions } from "../workers/workflows/functions";
import { requestLogger } from "./middleware/logger";
import { githubWebhookRoutes } from "./routes/github-webhooks";
import { workbenchDaemonRoutes } from "./routes/workbench-daemon";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PORT = Number(process.env.PORT ?? 4000);
const FRONTEND_URL = process.env.FRONTEND_URL ?? "http://localhost:3000";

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

// Health probe — extend with DB/Redis pings once those are load-bearing.
app.get("/health", (c) => c.json({ status: "ok" }));

app.route("/api/webhooks/github", githubWebhookRoutes);
app.route("/api/workbench/daemon", workbenchDaemonRoutes);

// Inngest serve handler. Functions are registered from the flat registry.
app.on(
  ["GET", "POST", "PUT"],
  "/api/inngest",
  serveInngest({ client: inngest, functions: [...functions] }),
);

app.onError((err, c) => {
  console.error(`[server] Unhandled error on ${c.req.method} ${c.req.path}:`, err);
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
};

export default server;
