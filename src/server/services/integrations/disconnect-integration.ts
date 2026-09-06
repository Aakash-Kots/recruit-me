import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { IntegrationProvider } from "@/lib/enums/integrations";
import { IntegrationNotFoundError } from "@/lib/errors/integrations";
import { deleteCalWebhook } from "@/server/cal/cal-client";
import { openSecret } from "@/server/crypto/seal-secret";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationIntegration } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DisconnectIntegrationInput = {
  organizationId: string;
  actorUserId: string;
  provider: IntegrationProvider;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The row is deleted rather than marked off, because the point of a disconnect
// button is that the stored credentials stop existing. Calls already booked
// keep their rows: what happened on a lead is not undone by unplugging Cal.com.
/** Forget a workspace's connection and the credentials sealed inside it. */
export async function disconnectIntegration({
  organizationId,
  actorUserId,
  provider,
  database = db,
}: DisconnectIntegrationInput): Promise<void> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const deleted = await database
    .delete(organizationIntegration)
    .where(
      and(
        eq(organizationIntegration.organizationId, organizationId),
        eq(organizationIntegration.provider, provider),
      ),
    )
    .returning();
  const removed = deleted[0];
  if (!removed) throw new IntegrationNotFoundError();

  // After the delete, and never allowed to fail it: once the row is gone the
  // webhook can no longer reach anything, so an orphan left on the provider's
  // side is untidy rather than harmful, and a Cal.com outage must not block a
  // workspace from revoking its own credentials.
  if (removed.providerWebhookId === null) return;
  await deleteCalWebhook({
    apiKey: openSecret(removed.sealedApiKey),
    webhookId: removed.providerWebhookId,
  }).catch(() => undefined);
}
