import { and, eq } from "drizzle-orm";
import { AgentCredentialStatus, AgentProviderKind } from "@/lib/enums/workbench";
import type { AgentCredentialView } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { candidateAgentCredential } from "@/server/db/schema";
import { toAgentCredentialStatus } from "@/lib/helpers/workbench/to-agent-credential-status";
import { toAgentCredentialView } from "@/server/services/workbench/helpers";
import { decryptSecret } from "@/server/lib/crypto/encrypt-secret";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindAgentCredentialViewInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

type FindActiveAgentCredentialTokenInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Reads */
// /////////////////////////////////////////////

/** The candidate's Claude credential as the UI sees it, or null if none. */
export async function findAgentCredentialView({
  candidateProfileId,
  database = dbRead,
}: FindAgentCredentialViewInput): Promise<AgentCredentialView | null> {
  const [row] = await database
    .select()
    .from(candidateAgentCredential)
    .where(
      and(
        eq(candidateAgentCredential.candidateProfileId, candidateProfileId),
        eq(candidateAgentCredential.provider, AgentProviderKind.ClaudeCode),
      ),
    )
    .limit(1);

  return row ? toAgentCredentialView(row) : null;
}

// The only function that produces plaintext, and only into a sandbox env: kept
// separate from the view so no UI or action path can reach a token by accident.
/** The decrypted token to inject into a sandbox, or null when none is active. */
export async function findActiveAgentCredentialToken({
  candidateProfileId,
  database = dbRead,
}: FindActiveAgentCredentialTokenInput): Promise<string | null> {
  const [row] = await database
    .select({
      status: candidateAgentCredential.status,
      encryptedToken: candidateAgentCredential.encryptedToken,
    })
    .from(candidateAgentCredential)
    .where(
      and(
        eq(candidateAgentCredential.candidateProfileId, candidateProfileId),
        eq(candidateAgentCredential.provider, AgentProviderKind.ClaudeCode),
      ),
    )
    .limit(1);

  if (
    !row ||
    toAgentCredentialStatus(row.status) !== AgentCredentialStatus.Active ||
    row.encryptedToken === null
  ) {
    return null;
  }

  return decryptSecret(row.encryptedToken);
}
