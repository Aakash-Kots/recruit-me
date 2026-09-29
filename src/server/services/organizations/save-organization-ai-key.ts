import { ORGANIZATION_AI_KEY_HINT_LENGTH } from "@/lib/constants/ai-keys";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import { OrganizationAiKeyInvalidError } from "@/lib/errors/ai-keys";
import type { OrganizationAiKeySummary } from "@/lib/types/ai-keys";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationAiKey } from "@/server/db/schema";
import { encryptSecret } from "@/server/lib/crypto/encrypt-secret";
import { AI_PROVIDER_ADAPTERS } from "@/server/services/ai-key-proxy/providers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SaveOrganizationAiKeyServiceInput = {
  organizationId: string;
  actorUserId: string;
  provider: AiKeyProvider;
  key: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VERIFICATION_TIMEOUT_MS = 10_000;

const REJECTED_KEY_STATUSES = [401, 403];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A rejected key and an unreachable provider both refuse the save, but only a
// 401 or 403 says the key itself is wrong.
async function verifyProviderKey(
  provider: AiKeyProvider,
  key: string,
): Promise<void> {
  const { url, headers } =
    AI_PROVIDER_ADAPTERS[provider].buildVerificationRequest(key);
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(VERIFICATION_TIMEOUT_MS),
  }).catch(() => null);

  if (
    response === null ||
    (!response.ok && !REJECTED_KEY_STATUSES.includes(response.status))
  ) {
    throw new OrganizationAiKeyInvalidError(
      "The provider could not check this key right now; try again",
    );
  }
  if (!response.ok) throw new OrganizationAiKeyInvalidError();
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Verified against the provider before it is sealed, so a typo fails here rather
// than as a candidate's first request mid-assessment. Saving again replaces it.
/** Check, seal and store a workspace's key for one provider. */
export async function saveOrganizationAiKey({
  organizationId,
  actorUserId,
  provider,
  key,
  database = db,
}: SaveOrganizationAiKeyServiceInput): Promise<OrganizationAiKeySummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  await verifyProviderKey(provider, key);

  const now = new Date();
  const sealed = {
    encryptedKey: encryptSecret(key),
    keyHint: key.slice(-ORGANIZATION_AI_KEY_HINT_LENGTH),
    createdByUserId: actorUserId,
    lastVerifiedAt: now,
  };
  const [row] = await database
    .insert(organizationAiKey)
    .values({ ...sealed, organizationId, provider })
    .onConflictDoUpdate({
      target: [organizationAiKey.organizationId, organizationAiKey.provider],
      set: sealed,
    })
    .returning({
      keyHint: organizationAiKey.keyHint,
      lastVerifiedAt: organizationAiKey.lastVerifiedAt,
    });
  if (!row) throw new OrganizationAiKeyInvalidError();

  return { provider, keyHint: row.keyHint, lastVerifiedAt: row.lastVerifiedAt };
}
