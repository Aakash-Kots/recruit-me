import { AgentCredentialStatus, AgentProviderKind } from "@/lib/enums/workbench";
import { AgentCredentialSaveError } from "@/lib/errors/workbench";
import type { AgentCredentialView } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateAgentCredential } from "@/server/db/schema";
import { encryptSecret } from "@/server/lib/crypto/encrypt-secret";
import { toAgentCredentialView } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SaveAgentCredentialInput = {
  candidateProfileId: string;
  provider: AgentProviderKind;
  token: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One row per (candidate, provider): reconnecting overwrites in place so no
// history of destroyed tokens accumulates. lastVerifiedAt = connectedAt because
// setup-token's clean exit is itself the proof the token is live.
/** Seal and upsert a candidate's agent token; returns a view without the token. */
export async function saveAgentCredential({
  candidateProfileId,
  provider,
  token,
  database = db,
}: SaveAgentCredentialInput): Promise<AgentCredentialView> {
  const now = new Date();
  const encryptedToken = encryptSecret(token);
  const tokenHint = token.slice(-4);

  const [row] = await database
    .insert(candidateAgentCredential)
    .values({
      candidateProfileId,
      provider,
      encryptedToken,
      tokenHint,
      status: AgentCredentialStatus.Active,
      connectedAt: now,
      lastVerifiedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        candidateAgentCredential.candidateProfileId,
        candidateAgentCredential.provider,
      ],
      set: {
        encryptedToken,
        tokenHint,
        status: AgentCredentialStatus.Active,
        connectedAt: now,
        lastVerifiedAt: now,
        revokedAt: null,
        invalidatedAt: null,
      },
    })
    .returning();
  if (!row) throw new AgentCredentialSaveError();

  return toAgentCredentialView(row);
}
