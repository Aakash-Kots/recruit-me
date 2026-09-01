import { NonRetriableError } from "inngest";
import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  ResumeDocumentError,
  ResumeExtractionError,
  ResumeSupersededError,
  ResumeUploadIncompleteError,
} from "@/lib/errors/resume";
import { StorageObjectNotFoundError } from "@/lib/errors/storage";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Retrying these repeats identical work: the bytes will not become a different
// document, and a schema failure already spent its budget inside the helper.
/** Translate resume errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof ResumeDocumentError ||
    error instanceof ResumeExtractionError ||
    error instanceof ResumeUploadIncompleteError ||
    error instanceof ResumeSupersededError ||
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
