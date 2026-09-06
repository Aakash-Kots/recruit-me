import type {
  IntegrationProvider,
  IntegrationStatus,
} from "@/lib/enums/integrations";
import { toIntegrationStatus } from "@/lib/helpers/integrations/to-integration-status";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { findOrganizationIntegration } from "@/server/services/integrations/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadIntegrationStatusInput = {
  organizationId: string;
  actorUserId: string;
  provider: IntegrationProvider;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Member-gated where reading the summary is not, because this answers only
// "does scheduling work here" — the surfaces that decide whether to offer a
// booking link have no business knowing the endpoint token.
/** Where a workspace's connection stands, or null when it has none. */
export async function readIntegrationStatus({
  organizationId,
  actorUserId,
  provider,
  database = dbRead,
}: ReadIntegrationStatusInput): Promise<IntegrationStatus | null> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findOrganizationIntegration({
    organizationId,
    provider,
    database,
  });

  return row ? toIntegrationStatus(row.status) : null;
}
