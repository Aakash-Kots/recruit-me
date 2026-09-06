import { randomBytes } from "node:crypto";
import { WEBHOOK_SIGNING_SECRET_BYTES } from "@/lib/constants/integrations";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { IntegrationProvider, IntegrationStatus } from "@/lib/enums/integrations";
import {
  IntegrationAlreadyConnectedError,
  IntegrationNotFoundError,
} from "@/lib/errors/integrations";
import type { ConnectIntegrationResult } from "@/lib/types/integrations";
import { readCalAccount } from "@/server/cal/cal-client";
import { sealSecret } from "@/server/crypto/seal-secret";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationIntegration } from "@/server/db/schema";
import {
  findOrganizationIntegration,
  toIntegrationSummary,
} from "@/server/services/integrations/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConnectCalIntegrationInput = {
  organizationId: string;
  actorUserId: string;
  /** The workspace's own Cal.com personal API key, sealed before it is stored. */
  apiKey: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Reconnecting would mint a new endpoint token and silently break the webhook
// the workspace already registered, so a second connect is refused rather than
// allowed to overwrite. Disconnecting first is the explicit way through.
/** Bind a workspace to its own Cal.com account, sealing both credentials. */
export async function connectCalIntegration({
  organizationId,
  actorUserId,
  apiKey,
  database = db,
}: ConnectCalIntegrationInput): Promise<ConnectIntegrationResult> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const existing = await findOrganizationIntegration({
    organizationId,
    provider: IntegrationProvider.CalCom,
    database,
  });
  if (existing) throw new IntegrationAlreadyConnectedError();

  // Proves the key works before anything is written, so a typo never leaves a
  // half-connected workspace whose webhook accepts deliveries nothing can read.
  const account = await readCalAccount(apiKey);
  const webhookSigningSecret = randomBytes(
    WEBHOOK_SIGNING_SECRET_BYTES,
  ).toString("base64url");

  const [created] = await database
    .insert(organizationIntegration)
    .values({
      organizationId,
      provider: IntegrationProvider.CalCom,
      status: IntegrationStatus.PendingVerification,
      sealedApiKey: sealSecret(apiKey),
      sealedWebhookSecret: sealSecret(webhookSigningSecret),
      externalAccountLabel: account.label,
      lastVerifiedAt: new Date(),
      connectedByUserId: actorUserId,
    })
    .returning();
  if (!created) throw new IntegrationNotFoundError("Connection was not saved");

  return {
    integration: toIntegrationSummary(created),
    webhookSigningSecret,
  };
}
