import { and, eq } from "drizzle-orm";
import { AgentCredentialStatus, AgentProviderKind } from "@/lib/enums/workbench";
import { AgentCredentialNotFoundError } from "@/lib/errors/workbench";
import type { AgentCredentialView } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateAgentCredential } from "@/server/db/schema";
import { toAgentCredentialView } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkAgentCredentialInvalidInput = {
  candidateProfileId: string;
  provider: AgentProviderKind;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Idempotent: a second failing turn re-setting invalid changes nothing. The
// ciphertext is left intact so the candidate can see the •••• hint and reconnect.
/** Flag a candidate's credential invalid after a turn proved the token is bad. */
export async function markAgentCredentialInvalid({
  candidateProfileId,
  provider,
  database = db,
}: MarkAgentCredentialInvalidInput): Promise<AgentCredentialView> {
  const [row] = await database
    .update(candidateAgentCredential)
    .set({ status: AgentCredentialStatus.Invalid, invalidatedAt: new Date() })
    .where(
      and(
        eq(candidateAgentCredential.candidateProfileId, candidateProfileId),
        eq(candidateAgentCredential.provider, provider),
      ),
    )
    .returning();
  if (!row) throw new AgentCredentialNotFoundError();

  return toAgentCredentialView(row);
}
