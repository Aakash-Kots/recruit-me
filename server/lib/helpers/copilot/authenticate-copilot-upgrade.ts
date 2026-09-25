import { env } from "@/env";
import { CopilotCloseCode, CopilotThreadAccess } from "@/lib/enums/copilot";
import { CopilotThreadNotFoundError } from "@/lib/errors/copilot";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { verifyCopilotAccessToken } from "@/lib/helpers/copilot/copilot-access-token";
import { db } from "@/server/db/client";
import { resolveCopilotThreadAccess } from "@/server/services/copilot/helpers";
import type { CopilotUpgradeAuthResult } from "../../types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The token is signed but replayable within its TTL, so membership and thread access
// are re-checked against the database, and a token can never grant more than they do.
/** Verify a copilot socket token and re-confirm its claims against the database. */
export async function authenticateCopilotUpgrade(
  token: string,
): Promise<CopilotUpgradeAuthResult> {
  const claims = await verifyCopilotAccessToken({
    token,
    accessSecret: env.BETTER_AUTH_SECRET,
  });
  if (claims === null) {
    return { ok: false, code: CopilotCloseCode.Unauthorized };
  }

  try {
    const liveAccess = await resolveCopilotThreadAccess({
      organizationId: claims.organizationId,
      userId: claims.userId,
      threadId: claims.threadId,
      database: db,
    });
    const access =
      claims.access === CopilotThreadAccess.Author &&
      liveAccess === CopilotThreadAccess.Author
        ? CopilotThreadAccess.Author
        : CopilotThreadAccess.Reader;
    return { ok: true, claims: { ...claims, access } };
  } catch (error: unknown) {
    // Only a genuine authorization outcome closes for good. A transient fault (a DB
    // blip) maps to the retryable Unauthorized so the client re-mints and reconnects.
    if (error instanceof OrganizationMembershipRequiredError) {
      return { ok: false, code: CopilotCloseCode.Forbidden };
    }
    if (error instanceof CopilotThreadNotFoundError) {
      return { ok: false, code: CopilotCloseCode.NotFound };
    }
    console.error("[copilot] upgrade authorization errored", error);
    return { ok: false, code: CopilotCloseCode.Unauthorized };
  }
}
