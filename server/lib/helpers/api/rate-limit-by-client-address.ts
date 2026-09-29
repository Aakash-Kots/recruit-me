import type { Context } from "hono";
import { getConnInfo } from "hono/bun";
import { createMiddleware } from "hono/factory";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RateLimitByClientAddressInput = {
  limiter: RateLimiterMemory;
  message: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The shared key every request lands on when no address can be read. */
const UNKNOWN_CLIENT_ADDRESS = "unknown";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The forwarded header is trusted because this only keys a rate limit: behind
// the tunnel every socket address is the proxy's, and a spoofed header buys a
// caller a fresh budget, never access.
function readClientAddress(c: Context): string {
  const forwarded = c.req.header("X-Forwarded-For")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;

  try {
    return getConnInfo(c).remote.address ?? UNKNOWN_CLIENT_ADDRESS;
  } catch {
    return UNKNOWN_CLIENT_ADDRESS;
  }
}

// For routes that run before any token exists to key on; anything a caller can
// reach without credentials should also be bounded by what it presents.
/** Build middleware that rate-limits an unauthenticated route per client address. */
export function rateLimitByClientAddress({
  limiter,
  message,
}: RateLimitByClientAddressInput) {
  return createMiddleware(async (c, next) => {
    try {
      await limiter.consume(readClientAddress(c));
    } catch (error) {
      if (!(error instanceof RateLimiterRes)) throw error;
      c.header("Retry-After", String(Math.ceil(error.msBeforeNext / 1000)));
      return c.json({ error: { code: "RATE_LIMITED", message } }, 429);
    }
    await next();
  });
}
