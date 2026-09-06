import { NonRetriableError } from "inngest";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  GithubResourceNotFoundError,
  GithubRestError,
  GithubTokenInvalidError,
} from "@/lib/errors/github";
import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Rate limits and transient failures deliberately fall through to a retry: they
// are the two REST failures a later attempt actually fixes.
/** Translate delivery-processing errors into the retry policy Inngest applies. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof WebhookDeliveryNotFoundError ||
    error instanceof GithubResourceNotFoundError ||
    error instanceof GithubRestError ||
    error instanceof GithubTokenInvalidError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
