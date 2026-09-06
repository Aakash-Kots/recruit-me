import type { WebhookDeliveryStatus } from "@/lib/enums/webhooks";
import { markWebhookDeliveryStatus } from "@/server/services/webhooks/mark-delivery-status";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkDeliveryActivityInput = {
  webhookDeliveryId: string;
  status: WebhookDeliveryStatus;
  error?: string;
  expectedCurrentStatus?: WebhookDeliveryStatus;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Close out a delivery, reporting whether the guard let the write through. */
export async function executeMarkDeliveryActivity(
  input: MarkDeliveryActivityInput,
): Promise<boolean> {
  try {
    return await markWebhookDeliveryStatus(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
