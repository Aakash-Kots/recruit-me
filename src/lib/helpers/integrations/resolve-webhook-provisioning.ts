import type { CalWebhook } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveWebhookProvisioningInput = {
  existing: readonly CalWebhook[];
  subscriberUrl: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Reconnecting without this would leave the old webhook live and Cal.com would
// deliver every booking twice. The delivery-id hash dedupes the copy, so it is
// not a correctness bug — it doubles volume and orphans a webhook we can no
// longer name. An active duplicate wins, because that is the one delivering.
/** The id of the webhook provisioning should adopt, or null to create one. */
export function resolveWebhookProvisioning({
  existing,
  subscriberUrl,
}: ResolveWebhookProvisioningInput): string | null {
  const ours = existing.filter(
    (webhook) => webhook.subscriberUrl === subscriberUrl,
  );

  return (ours.find((webhook) => webhook.active) ?? ours[0])?.id ?? null;
}
