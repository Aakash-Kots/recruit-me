import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { IntegrationProvider } from "@/lib/enums/integrations";
import { IntegrationNotFoundError } from "@/lib/errors/integrations";
import type { CalEventTypeOption } from "@/lib/types/integrations";
import { listCalEventTypes } from "@/server/cal/cal-client";
import { openSecret } from "@/server/crypto/seal-secret";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationIntegration } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListWorkspaceEventTypesInput = {
  organizationId: string;
  actorUserId: string;
  provider: IntegrationProvider;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Gated the same as saving a call link, because picking one is how a link gets
// saved; a viewer who cannot store the URL has no use for the list.
/** The bookable links on the connected account, for the call-link picker. */
export async function listWorkspaceEventTypes({
  organizationId,
  actorUserId,
  provider,
  database = db,
}: ListWorkspaceEventTypesInput): Promise<CalEventTypeOption[]> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [existing] = await database
    .select({ sealedApiKey: organizationIntegration.sealedApiKey })
    .from(organizationIntegration)
    .where(
      and(
        eq(organizationIntegration.organizationId, organizationId),
        eq(organizationIntegration.provider, provider),
      ),
    )
    .limit(1);
  if (!existing) throw new IntegrationNotFoundError();

  return listCalEventTypes(openSecret(existing.sealedApiKey));
}
