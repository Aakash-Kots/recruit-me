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

// Separate from the GitHub activity that writes the same column: the two
// differ in which failures are worth retrying, and that policy is the whole
// reason an activity exists rather than a direct service call.
/** Close out a Cal.com delivery, reporting whether the guard let the write through. */
export async function executeMarkCalDeliveryActivity(
  input: MarkDeliveryActivityInput,
): Promise<boolean> {
  try {
    return await markWebhookDeliveryStatus(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
