import { CAL_SUBSCRIBED_WEBHOOK_EVENTS } from "@/lib/constants/integrations";
import { resolveWebhookProvisioning } from "@/lib/helpers/integrations/resolve-webhook-provisioning";
import {
  createCalWebhook,
  listCalWebhooks,
  updateCalWebhook,
} from "@/server/cal/cal-client";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProvisionCalWebhookInput = {
  /** Already opened by the caller; this never reads a sealed column itself. */
  apiKey: string;
  subscriberUrl: string;
  webhookSigningSecret: string;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The point of doing this rather than asking an operator to fill in Cal.com's
// form: nobody ever holds the signing secret, so it cannot drift out of sync,
// and the webhook carries our five triggers rather than the 22 that form
// defaults to. Throws on failure — connect catches and falls back to manual.
/** Register or re-point this workspace's Cal.com webhook, returning its id. */
export async function provisionCalWebhook({
  apiKey,
  subscriberUrl,
  webhookSigningSecret,
}: ProvisionCalWebhookInput): Promise<string> {
  const adoptWebhookId = resolveWebhookProvisioning({
    existing: await listCalWebhooks(apiKey),
    subscriberUrl,
  });

  const webhook =
    adoptWebhookId === null
      ? await createCalWebhook({
          apiKey,
          subscriberUrl,
          triggers: CAL_SUBSCRIBED_WEBHOOK_EVENTS,
          secret: webhookSigningSecret,
        })
      : await updateCalWebhook({
          apiKey,
          webhookId: adoptWebhookId,
          subscriberUrl,
          triggers: CAL_SUBSCRIBED_WEBHOOK_EVENTS,
          secret: webhookSigningSecret,
        });

  return webhook.id;
}
