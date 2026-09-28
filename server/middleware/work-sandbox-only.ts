import type { Context, Next } from "hono";
import { SandboxPurpose } from "@/lib/enums/workbench";
import type { SandboxAuthEnv } from "./sandbox-auth";

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// A follow-up box runs no agent, so a follow-up daemon asking about agent
// credentials is one that has been tampered with.
/** Refuse a request from any sandbox other than the candidate's work sandbox. */
export async function workSandboxOnlyMiddleware(
  c: Context<SandboxAuthEnv>,
  next: Next,
) {
  if (c.get("sandbox").purpose !== SandboxPurpose.Work) {
    return c.json(
      {
        error: {
          code: "WORK_SANDBOX_ONLY",
          message: "Only the work sandbox may use this route",
        },
      },
      403,
    );
  }

  await next();
}
