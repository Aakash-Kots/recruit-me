import { and, eq } from "drizzle-orm";
import { env } from "@/env";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { RecruiterChatCloseCode } from "@/lib/enums/recruiter-chat";
import { verifyAssessmentChatAccessToken } from "@/lib/helpers/recruiter-chat/assessment-chat-access-token";
import { db } from "@/server/db/client";
import { assessmentChatThread } from "@/server/db/schema";
import { findWorkbenchAssessmentForOrganization } from "@/server/services/workbench/helpers";
import type { ChatUpgradeAuthResult } from "../../types/recruiter-chat";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The token is signed but replayable within its TTL, so membership, the
// assessment's org, and the thread are re-checked against the database, not trusted.
/** Verify a chat socket token and re-confirm its claims against the database. */
export async function authenticateChatUpgrade(
  token: string,
): Promise<ChatUpgradeAuthResult> {
  const claims = await verifyAssessmentChatAccessToken({
    token,
    accessSecret: env.BETTER_AUTH_SECRET,
  });
  if (claims === null) {
    return { ok: false, code: RecruiterChatCloseCode.Unauthorized };
  }

  try {
    await findWorkbenchAssessmentForOrganization({
      organizationId: claims.organizationId,
      actorUserId: claims.userId,
      assessmentId: claims.assessmentId,
      database: db,
    });
  } catch (error: unknown) {
    // Only a genuine authorization outcome is a permanent, no-retry Forbidden. A
    // transient fault (e.g. a DB blip) must not masquerade as one; map it to the
    // retryable Unauthorized so the client re-mints and reconnects.
    if (
      error instanceof OrganizationMembershipRequiredError ||
      error instanceof AssessmentNotFoundError
    ) {
      return { ok: false, code: RecruiterChatCloseCode.Forbidden };
    }
    console.error("[assessment-chat] upgrade authorization errored", error);
    return { ok: false, code: RecruiterChatCloseCode.Unauthorized };
  }

  const [thread] = await db
    .select({ id: assessmentChatThread.id })
    .from(assessmentChatThread)
    .where(
      and(
        eq(assessmentChatThread.id, claims.threadId),
        eq(assessmentChatThread.organizationId, claims.organizationId),
        eq(assessmentChatThread.assessmentId, claims.assessmentId),
      ),
    )
    .limit(1);
  if (thread === undefined) {
    return { ok: false, code: RecruiterChatCloseCode.NotFound };
  }

  return { ok: true, claims };
}
