import { createMiddleware } from "hono/factory";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import type { AgenticCaptureAuthEnv } from "../../../middleware/agentic-capture-auth";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RateLimitByAgenticDeviceInput = {
  limiter: RateLimiterMemory;
  message: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keyed by the authenticated device, so one machine's runaway hook loop cannot
// starve another's; must run after the auth middleware that sets the context.
/** Build middleware that rate-limits an authenticated agentic-capture route per device. */
export function rateLimitByAgenticDevice({
  limiter,
  message,
}: RateLimitByAgenticDeviceInput) {
  return createMiddleware<AgenticCaptureAuthEnv>(async (c, next) => {
    try {
      await limiter.consume(c.get("agenticDevice").deviceId);
    } catch (error) {
      if (!(error instanceof RateLimiterRes)) throw error;
      c.header("Retry-After", String(Math.ceil(error.msBeforeNext / 1000)));
      return c.json({ error: { code: "RATE_LIMITED", message } }, 429);
    }
    await next();
  });
}
