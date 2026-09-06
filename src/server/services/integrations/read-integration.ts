import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { IntegrationProvider } from "@/lib/enums/integrations";
import type { IntegrationSummary } from "@/lib/types/integrations";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  findOrganizationIntegration,
  toIntegrationSummary,
} from "@/server/services/integrations/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadIntegrationInput = {
  organizationId: string;
  actorUserId: string;
  provider: IntegrationProvider;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Manager-gated rather than member-gated because the summary carries the
// endpoint token, which is the unguessable half of the ingress URL. Surfaces
// that only need to know whether scheduling works read the status instead.
/** What the settings panel shows about a workspace's connection, or null. */
export async function readIntegration({
  organizationId,
  actorUserId,
  provider,
  database = dbRead,
}: ReadIntegrationInput): Promise<IntegrationSummary | null> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const row = await findOrganizationIntegration({
    organizationId,
    provider,
    database,
  });

  return row ? toIntegrationSummary(row) : null;
}
