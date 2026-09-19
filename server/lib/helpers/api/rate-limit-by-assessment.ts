import { createMiddleware } from "hono/factory";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import type { HarnessAuthEnv } from "../../../middleware/harness-auth";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RateLimitByAssessmentInput = {
  limiter: RateLimiterMemory;
  message: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keyed by the authenticated assessment, so one candidate's runaway loop cannot
// starve another's; must run after the auth middleware that sets the context.
/** Build middleware that rate-limits an authenticated harness route per assessment. */
export function rateLimitByAssessment({
  limiter,
  message,
}: RateLimitByAssessmentInput) {
  return createMiddleware<HarnessAuthEnv>(async (c, next) => {
    try {
      await limiter.consume(c.get("harness").assessmentId);
    } catch (error) {
      if (!(error instanceof RateLimiterRes)) throw error;
      c.header("Retry-After", String(Math.ceil(error.msBeforeNext / 1000)));
      return c.json({ error: { code: "RATE_LIMITED", message } }, 429);
    }
    await next();
  });
}
