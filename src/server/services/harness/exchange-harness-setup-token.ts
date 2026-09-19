import type { MintedHarnessTokens } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import { mintHarnessTokens } from "@/server/services/harness/mint-harness-tokens";
import { verifyHarnessSetupToken } from "@/server/services/harness/verify-harness-setup-token";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExchangeHarnessSetupTokenInput = {
  setupToken: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The install one-liner runs on the candidate's machine, so the long-lived push
// token is handed out only here after the short-lived setup token verifies, never
// baked into the served script.
/** Verify a harness setup token and mint the push token its install needs. */
export async function exchangeHarnessSetupToken({
  setupToken,
  database = db,
}: ExchangeHarnessSetupTokenInput): Promise<MintedHarnessTokens> {
  const { assessmentId } = await verifyHarnessSetupToken({ setupToken, database });
  return mintHarnessTokens({ assessmentId });
}
