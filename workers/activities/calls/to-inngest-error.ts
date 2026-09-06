import { NonRetriableError } from "inngest";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  IntegrationCredentialsInvalidError,
  SecretDecryptionError,
} from "@/lib/errors/integrations";
import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A rejected key and an unreadable credential are both operator problems a
// retry cannot fix; Cal.com being unavailable deliberately falls through to one.
/** Translate booking-processing errors into the retry policy Inngest applies. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof WebhookDeliveryNotFoundError ||
    error instanceof IntegrationCredentialsInvalidError ||
    error instanceof SecretDecryptionError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
