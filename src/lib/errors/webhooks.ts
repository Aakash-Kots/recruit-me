import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** A delivery conflicted on insert but could not then be read back. */
export class WebhookDeliveryPersistenceError extends AppError {
  constructor(message = "Could not record the webhook delivery") {
    super("WEBHOOK_DELIVERY_PERSISTENCE_FAILED", message);
  }
}

/** No `webhook_delivery` row exists for the id a workflow was handed. */
export class WebhookDeliveryNotFoundError extends AppError {
  constructor(message = "Webhook delivery not found") {
    super("WEBHOOK_DELIVERY_NOT_FOUND", message);
  }
}
