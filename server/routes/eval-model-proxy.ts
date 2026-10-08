import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import { env } from "@/env";
import {
  ANTHROPIC_API_VERSION,
  ANTHROPIC_ORIGIN,
} from "@/lib/constants/anthropic";
import {
  CODE_REVIEW_EFFORT,
  EVAL_MODEL_PROXY_MODELS,
} from "@/lib/constants/code-review";
import { AnthropicErrorType } from "@/lib/enums/ai";
import { evalModelProxyRequestSchema } from "@/lib/schemas";
import {
  ANTHROPIC_FORCED_TOOL_CHOICE_TYPES,
  ANTHROPIC_MAX_CACHE_BREAKPOINTS,
  EVAL_MODEL_PROXY_ANTHROPIC_BETAS,
  EVAL_MODEL_PROXY_BODY_LIMIT_BYTES,
  EVAL_MODEL_PROXY_CACHE_CONTROL,
  EVAL_MODEL_PROXY_FALLBACKS,
  EVAL_MODEL_PROXY_RATE_LIMIT,
  EVAL_MODEL_PROXY_RATE_LIMIT_WINDOW_SECONDS,
  EVAL_MODEL_PROXY_STRIPPED_FIELDS,
  EVAL_MODEL_PROXY_THINKING,
  EVAL_MODEL_PROXY_TOOL_CHOICE,
  EVAL_MODEL_PROXY_UPSTREAM_TIMEOUT_MS,
} from "../lib/constants/eval-model-proxy";
import {
  meterProxiedStream,
  recordProxiedCompletion,
} from "../lib/helpers/evals/meter-proxied-completion";
import type { AnthropicErrorBody } from "../lib/types/eval-model-proxy";
import {
  evalRunAuthMiddleware,
  type EvalRunAuthEnv,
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

// The sandbox holds only a run token. The Anthropic key, the model, the thinking
// config and the effort are all decided here, whatever the request body asks for.
/** An Anthropic Messages endpoint for agentic evals, metered per run; Anthropic-shaped, never `{ data }`. */
export const evalModelProxyRoutes = new Hono<EvalRunAuthEnv>()
  .use("*", evalRunAuthMiddleware)
  .post(
    "/anthropic/v1/messages",
    bodyLimit({
      maxSize: EVAL_MODEL_PROXY_BODY_LIMIT_BYTES,
      onError: (c) =>
        c.json<AnthropicErrorBody>(
          {
            type: "error",
            error: {
              type: AnthropicErrorType.RequestTooLarge,
              message: "Request body too large.",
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
        return c.json<AnthropicErrorBody>(
          {
            type: "error",
            error: {
              type: AnthropicErrorType.RateLimit,
              message: "Too many model calls for this run.",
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
        return c.json<AnthropicErrorBody>(
          {
            type: "error",
            error: {
              type: AnthropicErrorType.InvalidRequest,
              message: "Body is not a Messages API request.",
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
        return c.json<AnthropicErrorBody>(
          {
            type: "error",
            error: {
              type: AnthropicErrorType.InvalidRequest,
              message: `Model "${request.model}" is not served by this proxy.`,
            },
          },
          400,
        );
      }

      const apiKey = env.ANTHROPIC_API_KEY;
      if (apiKey === undefined) {
        console.error(
          `[eval-model-proxy] ANTHROPIC_API_KEY is unset; run ${evalRun.runId} cannot call the model`,
        );
        return c.json<AnthropicErrorBody>(
          {
            type: "error",
            error: {
              type: AnthropicErrorType.Api,
              message: "The model provider is not configured.",
            },
          },
          500,
        );
      }

      const isStream = request.stream === true;
      const forwarded = Object.fromEntries(
        Object.entries(request).filter(
          ([field]) => !EVAL_MODEL_PROXY_STRIPPED_FIELDS.includes(field),
        ),
      );
      const isToolChoiceForced =
        request.tool_choice !== undefined &&
        ANTHROPIC_FORCED_TOOL_CHOICE_TYPES.includes(request.tool_choice.type);
      const explicitBreakpoints =
        JSON.stringify([request.system, request.messages, request.tools]).match(
          /"cache_control":/g,
        )?.length ?? 0;
      const hasFreeBreakpoint =
        request.cache_control === undefined &&
        explicitBreakpoints < ANTHROPIC_MAX_CACHE_BREAKPOINTS;
      // Spread last so our fields replace any the client sent.
      const upstreamBody = {
        ...forwarded,
        thinking: EVAL_MODEL_PROXY_THINKING,
        output_config: { ...request.output_config, effort: CODE_REVIEW_EFFORT },
        fallbacks: EVAL_MODEL_PROXY_FALLBACKS,
        ...(isToolChoiceForced
          ? { tool_choice: EVAL_MODEL_PROXY_TOOL_CHOICE }
          : {}),
        ...(hasFreeBreakpoint
          ? { cache_control: EVAL_MODEL_PROXY_CACHE_CONTROL }
          : {}),
      };
      const betas = new Set([
        ...(c.req.header("anthropic-beta") ?? "")
          .split(",")
          .map((beta) => beta.trim())
          .filter((beta) => beta.length > 0),
        ...EVAL_MODEL_PROXY_ANTHROPIC_BETAS,
      ]);

      let upstream: Response;
      try {
        upstream = await fetch(`${ANTHROPIC_ORIGIN}/v1/messages`, {
          method: "POST",
          headers: {
            "x-api-key": apiKey,
            "anthropic-version":
              c.req.header("anthropic-version") ?? ANTHROPIC_API_VERSION,
            "anthropic-beta": [...betas].join(","),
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
        return c.json<AnthropicErrorBody>(
          {
            type: "error",
            error: {
              type: AnthropicErrorType.Api,
              message: "The model provider could not be reached.",
            },
          },
          502,
        );
      }

      // Unbilled: Anthropic charges nothing for a call it refuses with an error status.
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
    return c.json<AnthropicErrorBody>(
      {
        type: "error",
        error: { type: AnthropicErrorType.NotFound, message: "Not found." },
      },
      404,
    );
  });
