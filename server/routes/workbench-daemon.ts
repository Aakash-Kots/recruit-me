import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { daemonHeartbeatSchema } from "@/lib/schemas";
import type {
  DaemonBootstrap,
  GitCredentialsResponse,
} from "@/lib/schemas";
import { loadDaemonBootstrap } from "@/server/services/workbench/load-daemon-bootstrap";
import { mintGitCredentials } from "@/server/services/workbench/mint-git-credentials";
import { recordDaemonHeartbeat } from "@/server/services/workbench/record-daemon-heartbeat";
import { toDaemonErrorResponse } from "../lib/helpers/api/to-daemon-error-response";
import {
  sandboxAuthMiddleware,
  type SandboxAuthEnv,
} from "../middleware/sandbox-auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A heartbeat is three small numbers and a version string; anything larger is
// a daemon that has been tampered with, and it is rejected before it is parsed.
const HEARTBEAT_BODY_LIMIT_BYTES = 1024;

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Every route reads its assessment from the authenticated sandbox row, never
// from a body: a compromised daemon must not be able to name another candidate.
/** The API a sandbox daemon talks to, authenticated by its injected token. */
export const workbenchDaemonRoutes = new Hono<SandboxAuthEnv>()
  .use("*", sandboxAuthMiddleware)
  .get("/bootstrap", async (c) => {
    try {
      const bootstrap = await loadDaemonBootstrap({
        assessmentId: c.get("sandbox").assessmentId,
      });
      return c.json<{ data: DaemonBootstrap }>({ data: bootstrap });
    } catch (error) {
      return toDaemonErrorResponse(c, error);
    }
  })
  // No body: the repository is the one the authenticated assessment owns, and
  // git's credential helper protocol has nothing else worth asking for.
  .post("/git-credentials", async (c) => {
    try {
      const credentials = await mintGitCredentials({
        assessmentId: c.get("sandbox").assessmentId,
      });
      return c.json<{ data: GitCredentialsResponse }>({ data: credentials });
    } catch (error) {
      return toDaemonErrorResponse(c, error);
    }
  })
  .post(
    "/heartbeat",
    bodyLimit({ maxSize: HEARTBEAT_BODY_LIMIT_BYTES }),
    zValidator("json", daemonHeartbeatSchema),
    async (c) => {
      try {
        await recordDaemonHeartbeat({
          sandboxId: c.get("sandbox").sandboxId,
          heartbeat: c.req.valid("json"),
        });
        return c.json({ data: { recorded: true } }, 200);
      } catch (error) {
        return toDaemonErrorResponse(c, error);
      }
    },
  );
