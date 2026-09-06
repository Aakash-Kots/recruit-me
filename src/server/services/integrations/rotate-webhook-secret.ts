import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  CAL_SUBSCRIBED_WEBHOOK_EVENTS,
  WEBHOOK_SECRET_ROTATION_WINDOW_HOURS,
  WEBHOOK_SIGNING_SECRET_BYTES,
} from "@/lib/constants/integrations";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { IntegrationProvider } from "@/lib/enums/integrations";
import { buildCalWebhookUrl } from "@/lib/helpers/integrations/build-cal-webhook-url";
import {
  IntegrationNotFoundError,
  IntegrationScopeError,
} from "@/lib/errors/integrations";
import type { RotateWebhookSecretResult } from "@/lib/types/integrations";
import { updateCalWebhook } from "@/server/cal/cal-client";
import { openSecret, sealSecret } from "@/server/crypto/seal-secret";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationIntegration } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RotateWebhookSecretInput = {
  organizationId: string;
  actorUserId: string;
  provider: IntegrationProvider;
  /** Where the Hono server answers; the PATCH re-asserts the subscriber URL. */
  apiBaseUrl: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Cal.com is written first and the database second, because a stored secret
// Cal.com does not know about would reject every delivery, while a Cal.com
// secret we have not stored yet is still covered by the outgoing one.
/** Replace a workspace's signing secret, keeping the old one briefly valid. */
export async function rotateWebhookSecret({
  organizationId,
  actorUserId,
  provider,
  apiBaseUrl,
  database = db,
}: RotateWebhookSecretInput): Promise<RotateWebhookSecretResult> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [existing] = await database
    .select()
    .from(organizationIntegration)
    .where(
      and(
        eq(organizationIntegration.organizationId, organizationId),
        eq(organizationIntegration.provider, provider),
      ),
    )
    .limit(1);
  if (!existing) throw new IntegrationNotFoundError();
  if (existing.providerWebhookId === null) {
    throw new IntegrationScopeError(
      "This connection was set up by hand, so its secret has to be replaced in Cal.com",
    );
  }

  const webhookSigningSecret = randomBytes(
    WEBHOOK_SIGNING_SECRET_BYTES,
  ).toString("base64url");

  await updateCalWebhook({
    apiKey: openSecret(existing.sealedApiKey),
    webhookId: existing.providerWebhookId,
    subscriberUrl: buildCalWebhookUrl({
      apiBaseUrl,
      endpointToken: existing.endpointToken,
    }),
    triggers: CAL_SUBSCRIBED_WEBHOOK_EVENTS,
    secret: webhookSigningSecret,
  });

  const previousSecretExpiresAt = new Date(
    Date.now() + WEBHOOK_SECRET_ROTATION_WINDOW_HOURS * 60 * 60 * 1000,
  );

  await database
    .update(organizationIntegration)
    .set({
      sealedWebhookSecret: sealSecret(webhookSigningSecret),
      sealedPreviousWebhookSecret: existing.sealedWebhookSecret,
      previousWebhookSecretExpiresAt: previousSecretExpiresAt,
    })
    .where(eq(organizationIntegration.id, existing.id));

  return { previousSecretExpiresAt };
}
