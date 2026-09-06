import { and, eq } from "drizzle-orm";
import type {
  WebhookDeliveryStatus,
  WebhookProvider,
} from "@/lib/enums/webhooks";
import { WebhookDeliveryPersistenceError } from "@/lib/errors/webhooks";
import { toWebhookDeliveryStatus } from "@/lib/helpers/webhooks/to-delivery-status";
import type { WebhookDeliveryPayload } from "@/lib/types/webhooks";
import { db, type DbOrTransaction } from "@/server/db/client";
import { webhookDelivery } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordWebhookDeliveryInput = {
  provider: WebhookProvider;
  /** The provider's own delivery id; unique per provider, not globally. */
  deliveryId: string;
  event: string;
  action: string | null;
  installationId: string | null;
  repositoryGithubId: string | null;
  payload: WebhookDeliveryPayload;
  database?: DbOrTransaction;
};

type RecordWebhookDeliveryResult = {
  webhookDeliveryId: string;
  /** False when this provider already delivered this id. */
  wasInserted: boolean;
  /** The existing row's status on a duplicate, the new row's otherwise. */
  status: WebhookDeliveryStatus;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The existing row's status is read rather than discarded because a duplicate
// still sitting at `pending` means the first attempt died before it queued
// processing, and re-sending is how that delivery gets recovered.
/** Log a delivery, returning the existing row's id when it was already logged. */
export async function recordWebhookDelivery({
  provider,
  deliveryId,
  event,
  action,
  installationId,
  repositoryGithubId,
  payload,
  database = db,
}: RecordWebhookDeliveryInput): Promise<RecordWebhookDeliveryResult> {
  const [inserted] = await database
    .insert(webhookDelivery)
    .values({
      provider,
      deliveryId,
      event,
      action,
      installationId,
      repositoryGithubId,
      payload,
    })
    .onConflictDoNothing({
      target: [webhookDelivery.provider, webhookDelivery.deliveryId],
    })
    .returning({ id: webhookDelivery.id, status: webhookDelivery.status });

  if (inserted !== undefined) {
    return {
      webhookDeliveryId: inserted.id,
      wasInserted: true,
      status: toWebhookDeliveryStatus(inserted.status),
    };
  }

  const [existing] = await database
    .select({ id: webhookDelivery.id, status: webhookDelivery.status })
    .from(webhookDelivery)
    .where(
      and(
        eq(webhookDelivery.provider, provider),
        eq(webhookDelivery.deliveryId, deliveryId),
      ),
    )
    .limit(1);

  if (existing === undefined) throw new WebhookDeliveryPersistenceError();

  return {
    webhookDeliveryId: existing.id,
    wasInserted: false,
    status: toWebhookDeliveryStatus(existing.status),
  };
}
