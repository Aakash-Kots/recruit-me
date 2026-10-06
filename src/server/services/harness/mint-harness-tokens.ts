import {
  HARNESS_PUSH_TOKEN_TTL_MS,
  HARNESS_SETUP_TOKEN_TTL_MS,
} from "@/lib/constants/harness";
import { HarnessTokenPurpose } from "@/lib/enums/harness";
import { signHmacToken } from "@/lib/helpers/common/hmac-token";
import type {
  HarnessPushTokenPayload,
  HarnessSetupTokenPayload,
} from "@/lib/schemas";
import type { MintedHarnessTokens } from "@/lib/types/harness";
import { deriveAssessmentPushSecret } from "@/server/services/harness/derive-assessment-secrets";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintHarnessTokensInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// No token table: both tokens are stateless, signed with the assessment's derived
// secret, and revoked by the ingest window closing. Re-minting is idempotent —
// same secret, new expiry, and any token still within its window keeps working.
/** Mint an assessment's harness push and setup tokens from its derived secret. */
export async function mintHarnessTokens({
  assessmentId,
}: MintHarnessTokensInput): Promise<MintedHarnessTokens> {
  const accessSecret = deriveAssessmentPushSecret(assessmentId);
  const now = Date.now();
  const pushExpiresAt = now + HARNESS_PUSH_TOKEN_TTL_MS;
  const setupExpiresAt = now + HARNESS_SETUP_TOKEN_TTL_MS;

  const pushPayload: HarnessPushTokenPayload = {
    assessmentId,
    purpose: HarnessTokenPurpose.Push,
    expiresAt: pushExpiresAt,
  };
  const setupPayload: HarnessSetupTokenPayload = {
    assessmentId,
    purpose: HarnessTokenPurpose.Setup,
    expiresAt: setupExpiresAt,
  };

  const [pushToken, setupToken] = await Promise.all([
    signHmacToken({ payload: pushPayload, accessSecret }),
    signHmacToken({ payload: setupPayload, accessSecret }),
  ]);

  return { pushToken, pushExpiresAt, setupToken, setupExpiresAt };
}
