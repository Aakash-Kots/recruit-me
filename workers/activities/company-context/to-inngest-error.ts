import { NonRetriableError } from "inngest";
import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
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
  return error instanceof Error ? error : new Error(String(error));
}
