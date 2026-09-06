import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { WEBHOOK_SIGNING_SECRET_BYTES } from "@/lib/constants/integrations";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { IntegrationProvider, IntegrationStatus } from "@/lib/enums/integrations";
import {
  IntegrationAlreadyConnectedError,
  IntegrationNotFoundError,
} from "@/lib/errors/integrations";
import { buildCalWebhookUrl } from "@/lib/helpers/integrations/build-cal-webhook-url";
import type { ConnectIntegrationResult } from "@/lib/types/integrations";
import { readCalAccount } from "@/server/cal/cal-client";
import { provisionCalWebhook } from "@/server/services/integrations/provision-webhook";
import { sealSecret } from "@/server/crypto/seal-secret";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationIntegration } from "@/server/db/schema";
import type { OrganizationIntegration } from "@/server/db/types";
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
  /** Where the Hono server answers, so the subscriber URL can be built; services read no env. */
  apiBaseUrl: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every provisioning failure is swallowed, not just a scope refusal: a Cal.com
// outage during connect must not cost the workspace its connection either, and
// both leave the same recoverable state of a null provider_webhook_id.
/** Provision the webhook and record it, returning null if the provider refused. */
async function stampProvisionedWebhook(input: {
  integrationId: string;
  apiKey: string;
  subscriberUrl: string;
  webhookSigningSecret: string;
  database: DbOrTransaction;
}): Promise<OrganizationIntegration | null> {
  try {
    const providerWebhookId = await provisionCalWebhook({
      apiKey: input.apiKey,
      subscriberUrl: input.subscriberUrl,
      webhookSigningSecret: input.webhookSigningSecret,
    });

    const [stamped] = await input.database
      .update(organizationIntegration)
      .set({ providerWebhookId, webhookProvisionedAt: new Date() })
      .where(eq(organizationIntegration.id, input.integrationId))
      .returning();

    return stamped ?? null;
  } catch {
    return null;
  }
}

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
  apiBaseUrl,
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

  // Deliberately after the insert and deliberately not fatal: the subscriber URL
  // needs the endpoint token this row just minted, and a key too narrow to
  // manage webhooks still leaves a workspace that works via manual setup.
  const provisioned = await stampProvisionedWebhook({
    integrationId: created.id,
    apiKey,
    subscriberUrl: buildCalWebhookUrl({
      apiBaseUrl,
      endpointToken: created.endpointToken,
    }),
    webhookSigningSecret,
    database,
  });

  return {
    integration: toIntegrationSummary(provisioned ?? created),
    webhookSigningSecret,
    wasProvisioned: provisioned !== null,
  };
}
