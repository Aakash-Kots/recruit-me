import { and, eq } from "drizzle-orm";
import { WebhookDeliveryStatus } from "@/lib/enums/webhooks";
import { db, type DbOrTransaction } from "@/server/db/client";
import { webhookDelivery } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkWebhookDeliveryStatusInput = {
  webhookDeliveryId: string;
  status: WebhookDeliveryStatus;
  error?: string | null;
  /** Guards the transition; the update is a no-op if the row moved on. */
  expectedCurrentStatus?: WebhookDeliveryStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// expectedCurrentStatus exists because onFailure runs as its own Inngest
// function: without the guard, a send that exhausts retries after the delivery
// already processed would downgrade a good run to failed.
/** Move a delivery's status, optionally only from an expected prior status. */
export async function markWebhookDeliveryStatus({
  webhookDeliveryId,
  status,
  error = null,
  expectedCurrentStatus,
  database = db,
}: MarkWebhookDeliveryStatusInput): Promise<boolean> {
  const updated = await database
    .update(webhookDelivery)
    .set({
      status,
      error,
      ...(status === WebhookDeliveryStatus.Pending
        ? {}
        : { processedAt: new Date() }),
    })
    .where(
      and(
        eq(webhookDelivery.id, webhookDeliveryId),
        ...(expectedCurrentStatus === undefined
          ? []
          : [eq(webhookDelivery.status, expectedCurrentStatus)]),
      ),
    )
    .returning({ id: webhookDelivery.id });

  return updated.length > 0;
}
