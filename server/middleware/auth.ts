import type { Context, Next } from "hono";
import { auth } from "@/server/auth-config";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Shared Hono env so routes don't redeclare the authenticated context. */
export type AuthEnv = {
  Variables: {
    user: typeof auth.$Infer.Session.user;
    session: typeof auth.$Infer.Session.session;
  };
};

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

/** Require a valid Better Auth session; set user + session on the context. */
export async function authMiddleware(c: Context<AuthEnv>, next: Next) {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) {
    return c.json(
      { error: { code: "UNAUTHORIZED", message: "Not signed in" } },
      401,
    );
  }
  c.set("user", session.user);
  c.set("session", session.session);
  await next();
}
