import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import { HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE } from "@/lib/constants/harness";
import { SessionEventSource } from "@/lib/enums/workbench";
import { partitionSessionEvents } from "@/lib/helpers/workbench/partition-session-events";
import { harnessTelemetryBatchSchema } from "@/lib/schemas";
import type { SessionEventIngestResult } from "@/lib/types/workbench";
import { ingestTelemetryBatch } from "@/server/services/workbench/ingest-telemetry-batch";
import { toHarnessErrorResponse } from "../lib/helpers/api/to-harness-error-response";
import {
  harnessAuthMiddleware,
  type HarnessAuthEnv,
} from "../middleware/harness-auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The same ceiling the daemon uses: two hundred events of the largest stored
// payload, plus the transcript and session envelopes that ride the batch.
const TELEMETRY_BODY_LIMIT_BYTES = 2 * 1024 * 1024;

// One second short of a minute so the window is a rolling per-minute rate; a
// hook posts one request per tool call, far chattier than the batched daemon.
const RATE_LIMIT_WINDOW_SECONDS = 60;

// In memory rather than Redis: the limit stops a runaway hook loop, it does not
// meter, and each Hono process rate-limits the assessments that reach it.
const harnessTelemetryRateLimiter = new RateLimiterMemory({
  keyPrefix: "harness-telemetry",
  points: HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE,
  duration: RATE_LIMIT_WINDOW_SECONDS,
});

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// requestLogger logs only method, path and status on 4xx/5xx and never a body:
// a checked invariant here because a hook body carries the candidate's prompts.
/** The API a candidate's own harness pushes telemetry to, authenticated by its push token. */
export const harnessRoutes = new Hono<HarnessAuthEnv>()
  .use("*", harnessAuthMiddleware)
  .post(
    "/telemetry",
    bodyLimit({ maxSize: TELEMETRY_BODY_LIMIT_BYTES }),
    async (c, next) => {
      try {
        await harnessTelemetryRateLimiter.consume(c.get("harness").assessmentId);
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
    zValidator("json", harnessTelemetryBatchSchema),
    async (c) => {
      const receivedAt = new Date();
      const batch = c.req.valid("json");
      const { assessmentId } = c.get("harness");
      const { events, rejectedCount } = partitionSessionEvents(batch.events);

      try {
        const ingest = await ingestTelemetryBatch({
          emitter: { source: SessionEventSource.Harness, assessmentId },
          events,
          transcript: batch.transcript,
          sessions: batch.sessions,
          sentAt: new Date(batch.sentAt),
          receivedAt,
          preRejectedCount: rejectedCount,
          deferRollup: true,
        });
        return c.json<{ data: SessionEventIngestResult }>({ data: ingest }, 200);
      } catch (error) {
        return toHarnessErrorResponse(c, error);
      }
    },
  );
