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
  CompanySourceChangePageInvalidError,
  CompanySourceNotFoundError,
  CompanySourceRateLimitedError,
} from "@/lib/errors/company-context";
import {
  PublicFetchContentTypeError,
  PublicFetchHttpError,
  PublicFetchRedirectLimitError,
  PublicFetchTooLargeError,
  PublicUrlBlockedError,
} from "@/lib/errors/public-fetch";
import { StorageObjectNotFoundError } from "@/lib/errors/storage";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HTTP_TOO_MANY_REQUESTS = 429;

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
    error instanceof ValidationError ||
    error instanceof CompanySourceNotFoundError ||
    error instanceof CompanySourceChangePageInvalidError ||
    error instanceof PublicUrlBlockedError ||
    error instanceof PublicFetchTooLargeError ||
    error instanceof PublicFetchContentTypeError ||
    error instanceof PublicFetchRedirectLimitError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  // A site that asked us to wait is retried when it said; a missing page won't reappear.
  if (error instanceof CompanySourceRateLimitedError) {
    return new RetryAfterError(error.message, error.retryAt);
  }
  if (error instanceof PublicFetchHttpError) {
    if (error.retryAt !== null) return new RetryAfterError(error.message, error.retryAt);
    if (error.status >= 400 && error.status < 500 && error.status !== HTTP_TOO_MANY_REQUESTS) {
      return new NonRetriableError(error.message, { cause: error });
    }
  }
  // A throttled embed waits out Voyage's per-minute window instead of burning retries in it.
  if (error instanceof VoyageRequestError && error.status === 429) {
    return new RetryAfterError(error.message, VOYAGE_RATE_LIMIT_RETRY_DELAY_MS);
  }
  return error instanceof Error ? error : new Error(String(error));
}
