import { NonRetriableError } from "inngest";
import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { CaptureBodyMissingError } from "@/lib/errors/capture";
import {
  SessionRecordNotFoundError,
  SessionRecordUnreadableError,
} from "@/lib/errors/session-record";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A gone record, a body it names that was never stored, or a label answer that
// failed its schema reads the same on every retry, so each fails fast into onFailure.
/** Translate annotation-labelling errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof SessionRecordNotFoundError ||
    error instanceof SessionRecordUnreadableError ||
    error instanceof CaptureBodyMissingError ||
    error instanceof StructuredCompletionError ||
    error instanceof StructuredCompletionTruncatedError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
