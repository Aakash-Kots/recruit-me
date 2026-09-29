import { eq } from "drizzle-orm";
import { toAiKeyProvider } from "@/lib/helpers/ai-key/to-ai-key-providers";
import type { OrganizationAiKeySummary } from "@/lib/types/ai-keys";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { organizationAiKey } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListOrganizationAiKeysInput = {
  organizationId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Never selects the sealed key: callers only ever need which providers are held.
/** The providers a workspace holds a key for, with each key's hint. */
export async function listOrganizationAiKeys({
  organizationId,
  database = dbRead,
}: ListOrganizationAiKeysInput): Promise<OrganizationAiKeySummary[]> {
  const rows = await database
    .select({
      provider: organizationAiKey.provider,
      keyHint: organizationAiKey.keyHint,
      lastVerifiedAt: organizationAiKey.lastVerifiedAt,
    })
    .from(organizationAiKey)
    .where(eq(organizationAiKey.organizationId, organizationId));

  return rows.flatMap((row) => {
    const provider = toAiKeyProvider(row.provider);
    return provider === null ? [] : [{ ...row, provider }];
  });
}
