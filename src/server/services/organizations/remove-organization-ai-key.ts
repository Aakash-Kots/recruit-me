import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationAiKey } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RemoveOrganizationAiKeyServiceInput = {
  organizationId: string;
  actorUserId: string;
  provider: AiKeyProvider;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every live candidate key checks for this row per request, so removing it cuts
// the provider off for all of them at once. Removing an absent key is a no-op.
/** Delete a workspace's key for one provider. */
export async function removeOrganizationAiKey({
  organizationId,
  actorUserId,
  provider,
  database = db,
}: RemoveOrganizationAiKeyServiceInput): Promise<void> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  await database
    .delete(organizationAiKey)
    .where(
      and(
        eq(organizationAiKey.organizationId, organizationId),
        eq(organizationAiKey.provider, provider),
      ),
    );
}
