import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { webhookDelivery } from "@/server/db/schema";
import type { WebhookDelivery } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindWebhookDeliveryInput = {
  webhookDeliveryId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read one logged delivery, payload included, by its row id. */
export async function findWebhookDelivery({
  webhookDeliveryId,
  database = db,
}: FindWebhookDeliveryInput): Promise<WebhookDelivery | null> {
  const [row] = await database
    .select()
    .from(webhookDelivery)
    .where(eq(webhookDelivery.id, webhookDeliveryId))
    .limit(1);
  return row ?? null;
}
