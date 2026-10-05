import { NonRetriableError } from "inngest";
import {
  SessionRecordNotFoundError,
  SessionRecordUnreadableError,
} from "@/lib/errors/session-record";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A gone record or a value the enums lost reads the same on every retry. An
// open scope is left retryable: its end is a write a retry outlives.
/** Translate session-record errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof SessionRecordNotFoundError ||
    error instanceof SessionRecordUnreadableError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
