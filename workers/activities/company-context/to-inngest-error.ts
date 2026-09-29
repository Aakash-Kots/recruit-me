import { NonRetriableError, RetryAfterError } from "inngest";
import { VOYAGE_RATE_LIMIT_RETRY_DELAY_MS } from "@/lib/constants/chunks";
import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
  VoyageRequestError,
} from "@/lib/errors/ai";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  CompanyDocumentFormatError,
  CompanyDocumentNotFoundError,
  CompanyDocumentTooLargeError,
  CompanyDocumentUnreadableError,
} from "@/lib/errors/company-context";
import { StorageObjectNotFoundError } from "@/lib/errors/storage";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Retrying these repeats identical work: the bytes will not become a different
// document, and a schema failure already spent its budget inside the helper.
/** Translate company-context errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof CompanyDocumentFormatError ||
    error instanceof CompanyDocumentTooLargeError ||
    error instanceof CompanyDocumentUnreadableError ||
    error instanceof CompanyDocumentNotFoundError ||
    error instanceof StorageObjectNotFoundError ||
    error instanceof StructuredCompletionError ||
    error instanceof StructuredCompletionTruncatedError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  // A throttled embed waits out Voyage's per-minute window instead of burning retries in it.
  if (error instanceof VoyageRequestError && error.status === 429) {
    return new RetryAfterError(error.message, VOYAGE_RATE_LIMIT_RETRY_DELAY_MS);
  }
  return error instanceof Error ? error : new Error(String(error));
}
