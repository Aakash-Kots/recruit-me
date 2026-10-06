import { env } from "@/env";
import { AssessmentActivityStreamUnavailableError } from "@/lib/errors/assessment-activity";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { verifyHmacToken } from "@/lib/helpers/common/hmac-token";
import { assessmentActivityStreamTokenPayloadSchema } from "@/lib/schemas";
import { db } from "@/server/db/client";
import { assertAssessmentActivityStreamable } from "@/server/services/assessment-activity/helpers";
import { AssessmentActivityStreamAuthFailure } from "../../enums/assessment-activity";
import type {
  ActivityStreamAuthResult,
  AuthenticateActivityStreamInput,
} from "../../types/assessment-activity";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The token is replayable within its TTL, so ownership and status are re-read:
// one indexed read per open, never per frame.
/** Verify an activity stream token against the path's assessment and its current state. */
export async function authenticateActivityStream({
  token,
  assessmentId,
}: AuthenticateActivityStreamInput): Promise<ActivityStreamAuthResult> {
  const claims = await verifyHmacToken({
    token,
    accessSecret: env.BETTER_AUTH_SECRET,
    schema: assessmentActivityStreamTokenPayloadSchema,
  });
  if (claims === null) {
    return {
      ok: false,
      failure: AssessmentActivityStreamAuthFailure.Unauthorized,
    };
  }
  if (claims.assessmentId !== assessmentId) {
    return {
      ok: false,
      failure: AssessmentActivityStreamAuthFailure.Forbidden,
    };
  }

  try {
    await assertAssessmentActivityStreamable({
      userId: claims.userId,
      assessmentId,
      database: db,
    });
  } catch (error) {
    if (
      error instanceof AssessmentNotFoundError ||
      error instanceof AssessmentActivityStreamUnavailableError
    ) {
      return {
        ok: false,
        failure: AssessmentActivityStreamAuthFailure.Forbidden,
      };
    }
    throw error;
  }

  return { ok: true, claims };
}
