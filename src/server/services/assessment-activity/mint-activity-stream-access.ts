import {
  ASSESSMENT_ACTIVITY_STREAM_ROUTE_PREFIX,
  ASSESSMENT_ACTIVITY_STREAM_TOKEN_AUDIENCE,
  ASSESSMENT_ACTIVITY_STREAM_TOKEN_TTL_MS,
} from "@/lib/constants/assessment-activity";
import { signHmacToken } from "@/lib/helpers/common/hmac-token";
import type { AssessmentActivityStreamTokenClaims } from "@/lib/schemas";
import type {
  AssessmentActivityStreamAccess,
  MintAssessmentActivityStreamAccessInput,
} from "@/lib/types/assessment-activity";
import { env } from "@/env";
import { db } from "@/server/db/client";
import { assertAssessmentActivityStreamable } from "@/server/services/assessment-activity/helpers";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The stream lives on the Hono origin, where the session cookie does not reach,
// so the candidate's ownership is proven here and carried in a signed token.
/** Mint a short-lived token, and the URL it opens, for a candidate's live activity stream. */
export async function mintAssessmentActivityStreamAccess({
  userId,
  assessmentId,
}: MintAssessmentActivityStreamAccessInput): Promise<AssessmentActivityStreamAccess> {
  await assertAssessmentActivityStreamable({
    userId,
    assessmentId,
    database: db,
  });

  const claims: AssessmentActivityStreamTokenClaims = {
    aud: ASSESSMENT_ACTIVITY_STREAM_TOKEN_AUDIENCE,
    assessmentId,
    userId,
    expiresAt: Date.now() + ASSESSMENT_ACTIVITY_STREAM_TOKEN_TTL_MS,
  };
  const streamUrl = new URL(
    `${ASSESSMENT_ACTIVITY_STREAM_ROUTE_PREFIX}/${encodeURIComponent(assessmentId)}/activity/stream`,
    env.NEXT_PUBLIC_API_URL,
  );

  return {
    token: await signHmacToken({
      payload: claims,
      accessSecret: env.BETTER_AUTH_SECRET,
    }),
    streamUrl: streamUrl.toString(),
    expiresAt: claims.expiresAt,
  };
}
