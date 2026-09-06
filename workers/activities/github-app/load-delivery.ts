import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadDeliveryActivityInput = {
  webhookDeliveryId: string;
};

type DeliveryRouting = {
  event: string;
  action: string | null;
  installationId: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Routing facts only, never the payload: Inngest caps the sum of every step
// output in a run at 4 MiB, and the step that needs the payload re-reads the row.
/** Read what a logged delivery is, without carrying what it said. */
export async function executeLoadDeliveryActivity({
  webhookDeliveryId,
}: LoadDeliveryActivityInput): Promise<DeliveryRouting> {
  try {
    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    return {
      event: delivery.event,
      action: delivery.action,
      installationId: delivery.installationId,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
