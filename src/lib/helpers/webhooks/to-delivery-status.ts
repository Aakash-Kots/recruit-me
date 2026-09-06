import { WebhookDeliveryStatus } from "@/lib/enums/webhooks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored delivery status back as the enum, defaulting to pending. */
export function toWebhookDeliveryStatus(value: string): WebhookDeliveryStatus {
  return (
    Object.values(WebhookDeliveryStatus).find((entry) => entry === value) ??
    WebhookDeliveryStatus.Pending
  );
}
