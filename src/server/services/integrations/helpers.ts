import { and, eq } from "drizzle-orm";
import {
  IntegrationStatus,
  type IntegrationProvider,
} from "@/lib/enums/integrations";
import { toIntegrationStatus } from "@/lib/helpers/integrations/to-integration-status";
import { toIntegrationProvider } from "@/lib/helpers/integrations/to-integration-provider";
import type { IntegrationSummary } from "@/lib/types/integrations";
import type { DbOrTransaction } from "@/server/db/client";
import { organizationIntegration } from "@/server/db/schema";
import type { OrganizationIntegration } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindOrganizationIntegrationInput = {
  organizationId: string;
  provider: IntegrationProvider;
  database: DbOrTransaction;
};

type MarkIntegrationActiveInput = {
  organizationId: string;
  provider: IntegrationProvider;
  database: DbOrTransaction;
};

type FindIntegrationByEndpointTokenInput = {
  endpointToken: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One workspace's connection to one provider, or null when it has none. */
export async function findOrganizationIntegration({
  organizationId,
  provider,
  database,
}: FindOrganizationIntegrationInput): Promise<OrganizationIntegration | null> {
  const [row] = await database
    .select()
    .from(organizationIntegration)
    .where(
      and(
        eq(organizationIntegration.organizationId, organizationId),
        eq(organizationIntegration.provider, provider),
      ),
    )
    .limit(1);

  return row ?? null;
}

// The webhook route has only the path segment to go on, which is the whole
// point of it being unguessable and unique across every workspace.
/** The connection a provider's ingress path belongs to, or null. */
export async function findIntegrationByEndpointToken({
  endpointToken,
  database,
}: FindIntegrationByEndpointTokenInput): Promise<OrganizationIntegration | null> {
  const [row] = await database
    .select()
    .from(organizationIntegration)
    .where(eq(organizationIntegration.endpointToken, endpointToken))
    .limit(1);

  return row ?? null;
}

// Named rather than spread so adding a column to the table can never widen what
// a client is handed; a sealed credential has no field here to land in.
/** Narrow a stored connection to what a client is allowed to see. */
export function toIntegrationSummary(
  row: OrganizationIntegration,
): IntegrationSummary {
  return {
    integrationId: row.id,
    provider: toIntegrationProvider(row.provider),
    status: toIntegrationStatus(row.status),
    endpointToken: row.endpointToken,
    externalAccountLabel: row.externalAccountLabel,
    lastVerifiedAt: row.lastVerifiedAt,
    webhookProvisionedAt: row.webhookProvisionedAt,
    connectedAt: row.createdAt,
  };
}

// Connecting only proves the key works; a booking arriving with a token is what
// proves the whole round trip, so that is what flips the workspace to active.
/** Mark a connection as proven, once a booking has come back through it. */
export async function markIntegrationActive({
  organizationId,
  provider,
  database,
}: MarkIntegrationActiveInput): Promise<void> {
  await database
    .update(organizationIntegration)
    .set({ status: IntegrationStatus.Active, lastVerifiedAt: new Date() })
    .where(
      and(
        eq(organizationIntegration.organizationId, organizationId),
        eq(organizationIntegration.provider, provider),
      ),
    );
}
