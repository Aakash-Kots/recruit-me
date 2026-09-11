import { and, eq } from "drizzle-orm";
import { AgentCredentialStatus, AgentProviderKind } from "@/lib/enums/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateAgentCredential } from "@/server/db/schema";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevokeAgentCredentialInput = {
  userId: string;
  provider: AgentProviderKind;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Resolving through the candidate's own profile is the ownership gate: a
// candidate can only revoke their own row. The ciphertext is destroyed rather
// than merely flagged, so a revoked row can never be one bug away from resuming.
/** Destroy a candidate's sealed token and mark the row revoked. */
export async function revokeAgentCredential({
  userId,
  provider,
  database = db,
}: RevokeAgentCredentialInput): Promise<void> {
  const profile = await ensureCandidateProfile({ userId, database });
  await database
    .update(candidateAgentCredential)
    .set({
      status: AgentCredentialStatus.Revoked,
      revokedAt: new Date(),
      encryptedToken: null,
    })
    .where(
      and(
        eq(candidateAgentCredential.candidateProfileId, profile.id),
        eq(candidateAgentCredential.provider, provider),
      ),
    );
}
