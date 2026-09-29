import type { Context, Next } from "hono";
import {
  AGENTIC_CLI_VERSION_HEADER,
  AGENTIC_CLI_VERSION_MAX_LENGTH,
  AGENTIC_DEVICE_TOKEN_PREFIX,
} from "@/lib/constants/agentic-profile";
import { AgenticDeviceUnauthorizedError } from "@/lib/errors/agentic-profile";
import type { AuthenticatedAgenticDevice } from "@/lib/types/agentic-profile";
import { authenticateAgenticDevice } from "@/server/services/agentic-profile/authenticate-agentic-device";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Shared Hono env so agentic-capture routes don't redeclare the authenticated context. */
export type AgenticCaptureAuthEnv = {
  Variables: {
    agenticDevice: AuthenticatedAgenticDevice;
  };
};

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// The bearer token names the device and, through it, the candidate; a CLI never
// puts a profile id in a body it could otherwise forge.
/** Require an active device token; set the resolved device on the context. */
export async function agenticCaptureAuthMiddleware(
  c: Context<AgenticCaptureAuthEnv>,
  next: Next,
) {
  const header = c.req.header("Authorization");
  const deviceToken = header?.startsWith(`Bearer ${AGENTIC_DEVICE_TOKEN_PREFIX}`)
    ? header.slice("Bearer ".length)
    : null;

  if (deviceToken === null) {
    return c.json(
      { error: { code: "DEVICE_NOT_AUTHENTICATED", message: "Missing token" } },
      401,
    );
  }

  // Clamped because it is stored, and a header is as untrusted as a body.
  const cliVersion =
    c.req
      .header(AGENTIC_CLI_VERSION_HEADER)
      ?.trim()
      .slice(0, AGENTIC_CLI_VERSION_MAX_LENGTH) || null;

  try {
    c.set(
      "agenticDevice",
      await authenticateAgenticDevice({
        deviceToken,
        cliVersion,
        receivedAt: new Date(),
      }),
    );
  } catch (error) {
    if (!(error instanceof AgenticDeviceUnauthorizedError)) throw error;
    return c.json({ error: { code: error.code, message: error.message } }, 401);
  }

  await next();
}
