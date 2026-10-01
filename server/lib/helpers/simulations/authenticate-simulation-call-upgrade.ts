import { eq } from "drizzle-orm";
import { env } from "@/env";
import {
  SimulationCallCloseCode,
  SimulationCallTokenPurpose,
  SimulationConversationPurpose,
} from "@/lib/enums/simulations";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { verifyHmacToken } from "@/lib/helpers/common/hmac-token";
import { simulationCallTokenPayloadSchema } from "@/lib/schemas";
import { db } from "@/server/db/client";
import { simulationConversation } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import type { SimulationCallUpgradeAuthResult } from "../../types/simulations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The token is replayable within its TTL, so the conversation and its owner are
// re-read: a token never reaches a call its holder could not start today.
/** Verify a call socket token and re-confirm it against the conversation it names. */
export async function authenticateSimulationCallUpgrade(
  token: string,
): Promise<SimulationCallUpgradeAuthResult> {
  const claims = await verifyHmacToken({
    token,
    accessSecret: env.BETTER_AUTH_SECRET,
    schema: simulationCallTokenPayloadSchema,
  });
  if (claims === null) {
    return { ok: false, code: SimulationCallCloseCode.Unauthorized };
  }
  if (claims.conversationId === null) return { ok: true, claims };

  try {
    const [conversation] = await db
      .select({
        organizationId: simulationConversation.organizationId,
        purpose: simulationConversation.purpose,
        createdByUserId: simulationConversation.createdByUserId,
      })
      .from(simulationConversation)
      .where(eq(simulationConversation.id, claims.conversationId))
      .limit(1);
    if (conversation === undefined) {
      return { ok: false, code: SimulationCallCloseCode.NotFound };
    }
    const expectedPurpose =
      claims.purpose === SimulationCallTokenPurpose.Preview
        ? SimulationConversationPurpose.Preview
        : SimulationConversationPurpose.Assessment;
    if (
      conversation.purpose !== expectedPurpose ||
      conversation.createdByUserId !== claims.userId
    ) {
      return { ok: false, code: SimulationCallCloseCode.Forbidden };
    }
    if (expectedPurpose === SimulationConversationPurpose.Preview) {
      await assertOrganizationMember({
        organizationId: conversation.organizationId,
        userId: claims.userId,
      });
    }
    return { ok: true, claims };
  } catch (error: unknown) {
    // A transient fault maps to the retryable Unauthorized so the browser re-mints.
    if (error instanceof OrganizationMembershipRequiredError) {
      return { ok: false, code: SimulationCallCloseCode.Forbidden };
    }
    console.error("[simulation-call] upgrade authorization errored", error);
    return { ok: false, code: SimulationCallCloseCode.Unauthorized };
  }
}
