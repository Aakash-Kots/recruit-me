import type { Context, Next } from "hono";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Paths that stream or self-manage logging — skip the request logger for them.
const SKIP_PREFIXES = ["/api/inngest"];

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

/** Log requests, redacting query tokens; only surface responses with status >= 400. */
export async function requestLogger(c: Context, next: Next) {
  const { path } = c.req;
  if (SKIP_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return next();
  }

  const start = performance.now();
  await next();
  const status = c.res.status;
  if (status >= 400) {
    const elapsed = Math.round(performance.now() - start);
    const safePath = path.replace(/([?&]token=)[^&]+/g, "$1[redacted]");
    console.error(`[server] ${c.req.method} ${safePath} ${status} ${elapsed}ms`);
  }
}
