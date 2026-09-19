import type { Context, Next } from "hono";
import { HarnessNotAuthenticatedError } from "@/lib/errors/harness";
import type { AuthenticatedHarness } from "@/lib/types/harness";
import { authenticateHarness } from "@/server/services/harness/authenticate-harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Shared Hono env so harness routes don't redeclare the authenticated context. */
export type HarnessAuthEnv = {
  Variables: {
    harness: AuthenticatedHarness;
  };
};

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// The bearer token names the assessment it may push for; a harness never puts
// the assessment id in a body it could otherwise forge.
/** Require a valid push token; set the resolved harness assessment on the context. */
export async function harnessAuthMiddleware(
  c: Context<HarnessAuthEnv>,
  next: Next,
) {
  const header = c.req.header("Authorization");
  const pushToken = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : null;

  if (pushToken === null) {
    return c.json(
      {
        error: {
          code: "HARNESS_NOT_AUTHENTICATED",
          message: "Missing token",
        },
      },
      401,
    );
  }

  try {
    c.set(
      "harness",
      await authenticateHarness({ pushToken, receivedAt: new Date() }),
    );
  } catch (error) {
    if (!(error instanceof HarnessNotAuthenticatedError)) throw error;
    return c.json({ error: { code: error.code, message: error.message } }, 401);
  }

  await next();
}
