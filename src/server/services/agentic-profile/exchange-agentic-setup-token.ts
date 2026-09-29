import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  AGENTIC_DEVICE_TOKEN_BYTES,
  AGENTIC_DEVICE_TOKEN_PREFIX,
} from "@/lib/constants/agentic-profile";
import { AgenticSetupTokenInvalidError } from "@/lib/errors/agentic-profile";
import {
  decodeUnverifiedHmacPayload,
  verifyHmacToken,
} from "@/lib/helpers/common/hmac-token";
import { agenticSetupTokenPayloadSchema } from "@/lib/schemas";
import type { AgenticDeviceGrant } from "@/lib/types/agentic-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import { agenticCaptureDevice, candidateProfile, user } from "@/server/db/schema";
import { hashAgenticDeviceToken } from "@/server/services/agentic-profile/helpers";
import { isUniqueViolation } from "@/server/services/organizations/helpers";
import { deriveAgenticSetupSecret } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExchangeAgenticSetupTokenInput = {
  setupToken: string;
  hostname: string;
  platform: string;
  cliVersion: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every rejection is the same error so a caller cannot tell a forged signature
// from an expired or replayed token. The profile id is read unverified only to
// pick the verifying secret; a forged payload fails the signed verify after it.
/** Exchange a setup token for a new device and the device token only its CLI will ever hold. */
export async function exchangeAgenticSetupToken({
  setupToken,
  hostname,
  platform,
  cliVersion,
  database = db,
}: ExchangeAgenticSetupTokenInput): Promise<AgenticDeviceGrant> {
  const claims = decodeUnverifiedHmacPayload({
    token: setupToken,
    schema: agenticSetupTokenPayloadSchema,
  });
  if (!claims) throw new AgenticSetupTokenInvalidError();

  const verified = await verifyHmacToken({
    token: setupToken,
    accessSecret: deriveAgenticSetupSecret(claims.candidateProfileId),
    schema: agenticSetupTokenPayloadSchema,
  });
  if (!verified) throw new AgenticSetupTokenInvalidError();

  const [owner] = await database
    .select({ email: user.email })
    .from(candidateProfile)
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(eq(candidateProfile.id, verified.candidateProfileId))
    .limit(1);
  if (!owner) throw new AgenticSetupTokenInvalidError();

  const deviceId = crypto.randomUUID();
  const deviceToken = `${AGENTIC_DEVICE_TOKEN_PREFIX}${randomBytes(
    AGENTIC_DEVICE_TOKEN_BYTES,
  ).toString("base64url")}`;

  // A replayed setup token collides on the unique nonce, so a command left in
  // shell history or a screenshot mints at most one device.
  try {
    await database.insert(agenticCaptureDevice).values({
      id: deviceId,
      candidateProfileId: verified.candidateProfileId,
      tokenHash: hashAgenticDeviceToken(deviceToken),
      setupNonce: verified.nonce,
      consentVersion: verified.consentVersion,
      hostname,
      platform,
      cliVersion,
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AgenticSetupTokenInvalidError();
    throw error;
  }

  return { deviceToken, deviceId, candidateEmail: owner.email };
}
