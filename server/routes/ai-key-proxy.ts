import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import { OPENROUTER_UNREPORTED_COST_PRICE } from "@/lib/constants/ai-key-prices";
import { AI_KEY_PROXY_PATH } from "@/lib/constants/ai-keys";
import { AiPricingSource } from "@/lib/enums/ai-keys";
import { findAiModelPrice } from "@/lib/helpers/ai-key/find-ai-model-price";
import { resolveAiResponseCost } from "@/lib/helpers/ai-key/resolve-ai-response-cost";
import { recordCandidateAiSpend } from "@/server/services/ai-key/record-candidate-ai-spend";
import { forwardAiProviderRequest } from "@/server/services/ai-key-proxy/forward-ai-provider-request";
import { AI_PROVIDER_ADAPTERS } from "@/server/services/ai-key-proxy/providers";
import {
  AI_KEY_PROXY_BODY_LIMIT_BYTES,
  AI_KEY_PROXY_RATE_LIMIT_PER_MINUTE,
} from "../lib/constants/ai-key-proxy";
import {
  aiKeyAuthMiddleware,
  type AiKeyAuthEnv,
} from "../middleware/ai-key-auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RATE_LIMIT_WINDOW_SECONDS = 60;

// In memory rather than Redis: the limit stops a runaway agent loop, the budget
// is what meters, and each Hono process limits the assessments that reach it.
const aiKeyProxyRateLimiter = new RateLimiterMemory({
  keyPrefix: "ai-key-proxy",
  points: AI_KEY_PROXY_RATE_LIMIT_PER_MINUTE,
  duration: RATE_LIMIT_WINDOW_SECONDS,
});

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Every refusal is in the provider's own error shape, so Claude Code, Codex or
// Gemini CLI prints the reason instead of a parse failure. The budget is checked
// before forwarding, so spend can overshoot by the requests already in flight.
/** The model-provider proxy candidates reach with the AI key their assessment provides. */
export const aiKeyProxyRoutes = new Hono<AiKeyAuthEnv>().post(
  "/:provider/*",
  aiKeyAuthMiddleware,
  (c, next) => {
    const adapter = AI_PROVIDER_ADAPTERS[c.get("aiKey").provider];
    return bodyLimit({
      maxSize: AI_KEY_PROXY_BODY_LIMIT_BYTES,
      onError: (inner) =>
        inner.json(
          adapter.formatError({
            status: 413,
            message: "Request body is too large",
          }),
          413,
        ),
    })(c, next);
  },
  async (c) => {
    const { assessmentId, provider, providerApiKey } = c.get("aiKey");
    const adapter = AI_PROVIDER_ADAPTERS[provider];

    try {
      await aiKeyProxyRateLimiter.consume(assessmentId);
    } catch (error) {
      if (!(error instanceof RateLimiterRes)) throw error;
      c.header("Retry-After", String(Math.ceil(error.msBeforeNext / 1000)));
      return c.json(
        adapter.formatError({
          status: 429,
          message: "Too many requests on this AI key; slow down and retry",
        }),
        429,
      );
    }

    const path = c.req.path.slice(`${AI_KEY_PROXY_PATH}/${provider}`.length);
    const route = adapter.routes.find((entry) => entry.pattern.test(path));
    if (route === undefined) {
      console.warn(
        `[ai-key-proxy] ${provider} path is not allowlisted: ${path}`,
      );
      return c.json(
        adapter.formatError({
          status: 404,
          message: `${path} is not available through this AI key`,
        }),
        404,
      );
    }

    // No zValidator: the body is the provider's own request, passed through
    // as-is, and a zod failure would answer in our error shape, not theirs.
    const parsed: unknown = await c.req.json().catch(() => null);
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return c.json(
        adapter.formatError({
          status: 400,
          message: "Request body must be a JSON object",
        }),
        400,
      );
    }
    const body = { ...parsed };
    const context = { path, body };

    // A price-table provider allows only the models it can price; OpenRouter
    // reports its own cost and falls back to a high rate when it does not.
    const model = adapter.readModel(context);
    const price =
      adapter.pricingSource === AiPricingSource.ReportedCost
        ? OPENROUTER_UNREPORTED_COST_PRICE
        : model === null
          ? null
          : findAiModelPrice({ prices: adapter.prices, model });
    if (price === null) {
      return c.json(
        adapter.formatError({
          status: 400,
          message: `${model ?? "This model"} is not available through this AI key`,
        }),
        400,
      );
    }
    const costMultiplier = adapter.readCostMultiplier(context);

    try {
      return await forwardAiProviderRequest({
        adapter,
        route,
        path,
        search: new URL(c.req.url).searchParams,
        incomingHeaders: c.req.raw.headers,
        body,
        providerApiKey,
        onUsage: (usage) =>
          recordCandidateAiSpend({
            assessmentId,
            costNanoUsd: resolveAiResponseCost({
              pricingSource: adapter.pricingSource,
              usage,
              price,
              costMultiplier,
            }),
          }),
      });
    } catch (error) {
      console.error(
        `[ai-key-proxy] ${provider} upstream request failed:`,
        error,
      );
      return c.json(
        adapter.formatError({
          status: 502,
          message: "The provider could not be reached",
        }),
        502,
      );
    }
  },
);
