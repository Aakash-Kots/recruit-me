import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import {
  WORKBENCH_TELEMETRY_RATE_LIMIT,
  WORKBENCH_TELEMETRY_RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/constants/workbench";
import { SessionEventSource } from "@/lib/enums/workbench";
import { partitionSessionEvents } from "@/lib/helpers/workbench/partition-session-events";
import {
  daemonHeartbeatSchema,
  daemonTelemetryBatchSchema,
  markAgentCredentialInvalidBodySchema,
  saveAgentCredentialBodySchema,
} from "@/lib/schemas";
import type { DaemonBootstrap, GitCredentialsResponse } from "@/lib/schemas";
import type {
  AgentCredentialView,
  SessionEventIngestResult,
} from "@/lib/types/workbench";
import { db } from "@/server/db/client";
import { markAgentCredentialInvalid } from "@/server/services/workbench/mark-agent-credential-invalid";
import { recordAgentTranscript } from "@/server/services/workbench/record-agent-transcript";
import { saveAgentCredential } from "@/server/services/workbench/save-agent-credential";
import { resolveCandidateProfileForSandbox } from "@/server/services/workbench/helpers";
import { loadDaemonBootstrap } from "@/server/services/workbench/load-daemon-bootstrap";
import { mintGitCredentials } from "@/server/services/workbench/mint-git-credentials";
import { recordDaemonHeartbeat } from "@/server/services/workbench/record-daemon-heartbeat";
import { recordSessionEvents } from "@/server/services/workbench/record-session-events";
import { recordWorkbenchPrompts } from "@/server/services/workbench/record-workbench-prompts";
import { sendWorkbenchMetricsRollup } from "@/server/services/workbench/send-metrics-rollup";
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

// Two hundred events of the largest payload the service stores, plus envelopes.
const TELEMETRY_BODY_LIMIT_BYTES = 2 * 1024 * 1024;

// A provider name and a token capped at a few hundred chars; anything larger is
// not a credential the setup-token flow produced.
const AGENT_CREDENTIAL_BODY_LIMIT_BYTES = 4 * 1024;

// In memory rather than Redis: one sandbox talks to one Hono process for the
// life of a tunnel, and the limit exists to stop a runaway loop, not to meter.
const daemonTelemetryRateLimiter = new RateLimiterMemory({
  keyPrefix: "workbench-daemon-telemetry",
  points: WORKBENCH_TELEMETRY_RATE_LIMIT,
  duration: WORKBENCH_TELEMETRY_RATE_LIMIT_WINDOW_SECONDS,
});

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
  )
  .post(
    "/telemetry",
    bodyLimit({ maxSize: TELEMETRY_BODY_LIMIT_BYTES }),
    async (c, next) => {
      try {
        await daemonTelemetryRateLimiter.consume(c.get("sandbox").sandboxId);
      } catch (error) {
        if (!(error instanceof RateLimiterRes)) throw error;
        c.header("Retry-After", String(Math.ceil(error.msBeforeNext / 1000)));
        return c.json(
          {
            error: {
              code: "RATE_LIMITED",
              message: "Too many telemetry batches.",
            },
          },
          429,
        );
      }
      await next();
    },
    zValidator("json", daemonTelemetryBatchSchema),
    async (c) => {
      const receivedAt = new Date();
      const batch = c.req.valid("json");
      const { sandboxId, assessmentId } = c.get("sandbox");
      const { events, rejectedCount } = partitionSessionEvents(batch.events);

      try {
        // One transaction so a session's events and its transcript rows land
        // together: the browser never sees a rollup a stored row can't explain.
        const ingest = await db.transaction(async (tx) => {
          const result = await recordSessionEvents({
            emitter: {
              source: SessionEventSource.Daemon,
              sandboxId,
              assessmentId,
            },
            events,
            sentAt: new Date(batch.sentAt),
            receivedAt,
            preRejectedCount: rejectedCount,
            database: tx,
          });
          await recordAgentTranscript({
            sandboxAssessmentId: assessmentId,
            entries: batch.transcript,
            database: tx,
          });
          // Prompt rows are materialized here, not scored: the judge runs once
          // per session after submission, when the whole conversation is in.
          await recordWorkbenchPrompts({ assessmentId, database: tx });
          return result;
        });
        // After the write commits: a rollup that ran against the pre-commit
        // state would work without the batch it was triggered by.
        if (ingest.acceptedCount > 0) {
          await sendWorkbenchMetricsRollup({ assessmentId, receivedAt });
        }
        return c.json<{ data: SessionEventIngestResult }>(
          { data: ingest },
          200,
        );
      } catch (error) {
        return toDaemonErrorResponse(c, error);
      }
    },
  )
  // The daemon escrows the candidate's token here after setup-token exits clean;
  // the candidate is resolved from the authenticated assessment, never the body.
  .post(
    "/agent-credentials",
    bodyLimit({ maxSize: AGENT_CREDENTIAL_BODY_LIMIT_BYTES }),
    zValidator("json", saveAgentCredentialBodySchema),
    async (c) => {
      try {
        const { provider, token } = c.req.valid("json");
        const candidateProfileId = await resolveCandidateProfileForSandbox({
          assessmentId: c.get("sandbox").assessmentId,
        });
        const view = await saveAgentCredential({
          candidateProfileId,
          provider,
          token,
        });
        return c.json<{ data: AgentCredentialView }>({ data: view });
      } catch (error) {
        return toDaemonErrorResponse(c, error);
      }
    },
  )
  // A turn that failed to authenticate flags the row so the panel shows Reconnect.
  .post(
    "/agent-credentials/invalid",
    bodyLimit({ maxSize: AGENT_CREDENTIAL_BODY_LIMIT_BYTES }),
    zValidator("json", markAgentCredentialInvalidBodySchema),
    async (c) => {
      try {
        const { provider } = c.req.valid("json");
        const candidateProfileId = await resolveCandidateProfileForSandbox({
          assessmentId: c.get("sandbox").assessmentId,
        });
        const view = await markAgentCredentialInvalid({
          candidateProfileId,
          provider,
        });
        return c.json<{ data: AgentCredentialView }>({ data: view });
      } catch (error) {
        return toDaemonErrorResponse(c, error);
      }
    },
  );
