import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import { EvalRunEventSource } from "@/lib/enums/assessment-evals";
import { evalRunEventBatchSchema } from "@/lib/schemas";
import { recordEvalRunEvents } from "@/server/services/assessment-evals/record-eval-run-events";
import {
  EVAL_RUN_EVENTS_BODY_LIMIT_BYTES,
  EVAL_RUN_EVENTS_RATE_LIMIT,
  EVAL_RUN_EVENTS_RATE_LIMIT_WINDOW_SECONDS,
} from "../lib/constants/eval-run-events";
import {
  evalRunAuthMiddleware,
  type EvalRunAuthEnv,
} from "../middleware/eval-run-auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// In memory, like the model proxy's: it stops a runaway reporter loop, while
// the seq cap bounds how many rows a run can ever write.
const evalRunEventsRateLimiter = new RateLimiterMemory({
  keyPrefix: "eval-run-events",
  points: EVAL_RUN_EVENTS_RATE_LIMIT,
  duration: EVAL_RUN_EVENTS_RATE_LIMIT_WINDOW_SECONDS,
});

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Auth without the budget check, so a run that spent its budget can still say
// how it ended. The run and attempt come from the token, never the body.
/** Progress-event ingest for a running agentic eval's reviewer, authenticated by its run token. */
export const evalRunEventRoutes = new Hono<EvalRunAuthEnv>()
  .use("*", evalRunAuthMiddleware)
  .post(
    "/events",
    bodyLimit({
      maxSize: EVAL_RUN_EVENTS_BODY_LIMIT_BYTES,
      onError: (c) =>
        c.json(
          {
            error: {
              code: "BODY_TOO_LARGE",
              message: "Request body too large.",
            },
          },
          413,
        ),
    }),
    async (c, next) => {
      try {
        await evalRunEventsRateLimiter.consume(c.get("evalRun").runId);
      } catch (error) {
        if (!(error instanceof RateLimiterRes)) throw error;
        c.header("Retry-After", String(Math.ceil(error.msBeforeNext / 1000)));
        return c.json(
          {
            error: {
              code: "RATE_LIMITED",
              message: "Too many event batches for this run.",
            },
          },
          429,
        );
      }
      await next();
    },
    zValidator("json", evalRunEventBatchSchema),
    async (c) => {
      const { runId, attempt } = c.get("evalRun");
      const { events } = c.req.valid("json");
      await recordEvalRunEvents({
        events: events.map((event) => ({
          runId,
          attempt,
          source: EvalRunEventSource.Runner,
          dedupeKey: `${EvalRunEventSource.Runner}:${event.seq}`,
          payload: event.payload,
          occurredAt: new Date(event.occurredAt),
        })),
      });
      return c.body(null, 204);
    },
  );
