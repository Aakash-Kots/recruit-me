import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import { env } from "@/env";
import { EVAL_MODEL_PROXY_MODELS } from "@/lib/constants/code-review";
import {
  OPENROUTER_API_BASE_URL,
  OPENROUTER_FREE_EVAL_PROVIDER_PREFERENCES,
  OPENROUTER_FREE_MODEL_SUFFIX,
  OPENROUTER_PROVIDER_PREFERENCES,
} from "@/lib/constants/openrouter";
import { evalModelProxyRequestSchema } from "@/lib/schemas";
import {
  EVAL_MODEL_PROXY_BODY_LIMIT_BYTES,
  EVAL_MODEL_PROXY_RATE_LIMIT,
  EVAL_MODEL_PROXY_RATE_LIMIT_WINDOW_SECONDS,
  EVAL_MODEL_PROXY_UPSTREAM_TIMEOUT_MS,
} from "../lib/constants/eval-model-proxy";
import { OpenAiErrorType } from "../lib/enums/eval-model-proxy";
import {
  meterProxiedStream,
  recordProxiedCompletion,
} from "../lib/helpers/evals/meter-proxied-completion";
import type { OpenAiErrorBody } from "../lib/types/eval-model-proxy";
import {
  evalRunAuthMiddleware,
  type EvalRunAuthEnv,
  evalRunBudgetMiddleware,
} from "../middleware/eval-run-auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// In memory rather than Redis: the limit stops a runaway agent loop inside one
// run; the budget cap, not this, is what bounds spend.
const evalModelProxyRateLimiter = new RateLimiterMemory({
  keyPrefix: "eval-model-proxy",
  points: EVAL_MODEL_PROXY_RATE_LIMIT,
  duration: EVAL_MODEL_PROXY_RATE_LIMIT_WINDOW_SECONDS,
});

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// The sandbox holds only a run token. The OpenRouter key, the model and the
// provider block are all decided here, whatever the request body asks for.
/** An OpenAI-compatible chat-completions endpoint for agentic evals, metered per run; OpenAI-shaped, never `{ data }`. */
export const evalModelProxyRoutes = new Hono<EvalRunAuthEnv>()
  .use("*", evalRunAuthMiddleware)
  .use("*", evalRunBudgetMiddleware)
  .post(
    "/openrouter/v1/chat/completions",
    bodyLimit({
      maxSize: EVAL_MODEL_PROXY_BODY_LIMIT_BYTES,
      onError: (c) =>
        c.json<OpenAiErrorBody>(
          {
            error: {
              message: "Request body too large.",
              type: OpenAiErrorType.InvalidRequest,
              code: "BODY_TOO_LARGE",
            },
          },
          413,
        ),
    }),
    async (c, next) => {
      try {
        await evalModelProxyRateLimiter.consume(c.get("evalRun").runId);
      } catch (error) {
        if (!(error instanceof RateLimiterRes)) throw error;
        c.header("Retry-After", String(Math.ceil(error.msBeforeNext / 1000)));
        return c.json<OpenAiErrorBody>(
          {
            error: {
              message: "Too many model calls for this run.",
              type: OpenAiErrorType.RateLimit,
              code: "RATE_LIMITED",
            },
          },
          429,
        );
      }
      await next();
    },
    async (c) => {
      const evalRun = c.get("evalRun");
      const parsed = evalModelProxyRequestSchema.safeParse(
        await c.req.json().catch(() => null),
      );
      if (!parsed.success) {
        return c.json<OpenAiErrorBody>(
          {
            error: {
              message: "Body is not a chat-completions request.",
              type: OpenAiErrorType.InvalidRequest,
              code: "INVALID_BODY",
            },
          },
          400,
        );
      }

      const request = parsed.data;
      if (!EVAL_MODEL_PROXY_MODELS.includes(request.model)) {
        console.error(
          `[eval-model-proxy] model REJECTED: run ${evalRun.runId} asked for "${request.model}"`,
        );
        return c.json<OpenAiErrorBody>(
          {
            error: {
              message: `Model "${request.model}" is not served by this proxy.`,
              type: OpenAiErrorType.InvalidRequest,
              code: "MODEL_NOT_ALLOWED",
            },
          },
          400,
        );
      }

      const isStream = request.stream === true;
      // No free endpoint is ZDR, so an allowed free model gets the free block;
      // every paid one keeps the ZDR guarantee.
      const provider = request.model.endsWith(OPENROUTER_FREE_MODEL_SUFFIX)
        ? OPENROUTER_FREE_EVAL_PROVIDER_PREFERENCES
        : OPENROUTER_PROVIDER_PREFERENCES;
      // Spread last so our provider block replaces any the client sent.
      const upstreamBody = {
        ...request,
        provider,
        usage: { include: true },
        ...(isStream ? { stream_options: { include_usage: true } } : {}),
      };

      let upstream: Response;
      try {
        upstream = await fetch(`${OPENROUTER_API_BASE_URL}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(upstreamBody),
          signal: AbortSignal.any([
            c.req.raw.signal,
            AbortSignal.timeout(EVAL_MODEL_PROXY_UPSTREAM_TIMEOUT_MS),
          ]),
        });
      } catch (error) {
        if (c.req.raw.signal.aborted) throw error;
        console.error(
          `[eval-model-proxy] upstream unreachable for run ${evalRun.runId}:`,
          error,
        );
        return c.json<OpenAiErrorBody>(
          {
            error: {
              message: "The model provider could not be reached.",
              type: OpenAiErrorType.Api,
              code: "UPSTREAM_UNREACHABLE",
            },
          },
          502,
        );
      }

      // Unbilled: OpenRouter charges nothing for a refused call.
      if (!upstream.ok || upstream.body === null) {
        return new Response(upstream.body, {
          status: upstream.status,
          headers: {
            "content-type":
              upstream.headers.get("content-type") ?? "application/json",
          },
        });
      }

      if (!isStream) {
        const text = await upstream.text();
        await recordProxiedCompletion({
          evalRun,
          requestedModel: request.model,
          payloads: [text],
        });
        return new Response(text, {
          status: upstream.status,
          headers: { "content-type": "application/json" },
        });
      }

      const [toClient, toMeter] = upstream.body.tee();
      meterProxiedStream({
        evalRun,
        requestedModel: request.model,
        stream: toMeter,
      }).catch((error: unknown) => {
        console.error(
          `[eval-model-proxy] meter failed for run ${evalRun.runId}:`,
          error,
        );
      });

      return new Response(toClient, {
        status: upstream.status,
        headers: {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
        },
      });
    },
  )
  .all("*", (c) => {
    console.error(`[eval-model-proxy] unproxied ${c.req.method} ${c.req.path}`);
    return c.json<OpenAiErrorBody>(
      {
        error: {
          message: "Not found.",
          type: OpenAiErrorType.InvalidRequest,
          code: "NOT_FOUND",
        },
      },
      404,
    );
  });
