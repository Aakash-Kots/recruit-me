import { eq } from "drizzle-orm";
import { AGENTIC_SETUP_TOKEN_TTL_MS } from "@/lib/constants/agentic-profile";
import type { AgenticCaptureConsentVersion } from "@/lib/enums/agentic-profile";
import { NotFoundError } from "@/lib/errors/common";
import { signHmacToken } from "@/lib/helpers/common/hmac-token";
import type { AgenticSetupTokenPayload } from "@/lib/schemas";
import type { MintedAgenticSetupToken } from "@/lib/types/agentic-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, user } from "@/server/db/schema";
import { deriveAgenticSetupSecret } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintAgenticSetupTokenInput = {
  candidateProfileId: string;
  /** The capture consent the candidate ticked before generating the command. */
  consentVersion: AgenticCaptureConsentVersion;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Stateless: nothing is written until the exchange, where the nonce becomes the
// device row's unique `setup_nonce` and so makes the token single-use.
/** Mint the short-lived setup token the candidate page embeds in its connect command. */
export async function mintAgenticSetupToken({
  candidateProfileId,
  consentVersion,
  database = db,
}: MintAgenticSetupTokenInput): Promise<MintedAgenticSetupToken> {
  const [owned] = await database
    .select({ id: candidateProfile.id })
    .from(candidateProfile)
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(eq(candidateProfile.id, candidateProfileId))
    .limit(1);
  if (!owned) throw new NotFoundError("Candidate profile not found");

  const expiresAt = Date.now() + AGENTIC_SETUP_TOKEN_TTL_MS;
  const payload: AgenticSetupTokenPayload = {
    candidateProfileId,
    consentVersion,
    nonce: crypto.randomUUID(),
    expiresAt,
  };
  const setupToken = await signHmacToken({
    payload,
    accessSecret: deriveAgenticSetupSecret(candidateProfileId),
  });

  return { setupToken, expiresAt };
}
