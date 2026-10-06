import { HarnessTokenPurpose } from "@/lib/enums/harness";
import { signHmacToken } from "@/lib/helpers/common/hmac-token";
import type { HarnessPushTokenPayload } from "@/lib/schemas";
import { deriveAssessmentPushSecret } from "@/server/services/harness/derive-assessment-secrets";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintHarnessRepoTokenInput = {
  assessmentId: string;
  /** Epoch milliseconds after which the ingest edge rejects the token. */
  expiresAt: number;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Committed in plain text to a repository the candidate controls, so it grants
// exactly what a push token does and nothing more; the ingest window still closes it.
/** Mint the repo-purpose token provisioning bakes into the committed capture settings. */
export async function mintHarnessRepoToken({
  assessmentId,
  expiresAt,
}: MintHarnessRepoTokenInput): Promise<string> {
  const payload: HarnessPushTokenPayload = {
    assessmentId,
    purpose: HarnessTokenPurpose.Repo,
    expiresAt,
  };
  return signHmacToken({
    payload,
    accessSecret: deriveAssessmentPushSecret(assessmentId),
  });
}
