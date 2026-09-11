import type { Context, Next } from "hono";
import { SandboxNotAuthenticatedError } from "@/lib/errors/workbench";
import type { AuthenticatedSandbox } from "@/lib/types/workbench";
import { authenticateSandbox } from "@/server/services/workbench/authenticate-sandbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Shared Hono env so daemon routes don't redeclare the authenticated context. */
export type SandboxAuthEnv = {
  Variables: {
    sandbox: AuthenticatedSandbox;
  };
};

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// The bearer token identifies the sandbox row, which is what carries the
// assessment: a daemon never names the assessment it is asking about.
/** Require a live sandbox's daemon token; set the resolved sandbox on the context. */
export async function sandboxAuthMiddleware(
  c: Context<SandboxAuthEnv>,
  next: Next,
) {
  const header = c.req.header("Authorization");
  const daemonToken = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : null;

  if (daemonToken === null) {
    console.error(
      `[workbench] daemon auth REJECTED: no Bearer token on ${c.req.method} ${c.req.path}`,
    );
    return c.json(
      { error: { code: "SANDBOX_NOT_AUTHENTICATED", message: "Missing token" } },
      401,
    );
  }

  try {
    c.set("sandbox", await authenticateSandbox({ daemonToken }));
  } catch (error) {
    if (!(error instanceof SandboxNotAuthenticatedError)) throw error;
    return c.json({ error: { code: error.code, message: error.message } }, 401);
  }

  await next();
}
