import { NonRetriableError } from "inngest";
import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import {
  ClaimCitationError,
  ClaimNotVerifiableError,
} from "@/lib/errors/claims";
import { NotFoundError, ValidationError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Retrying these repeats identical work: a claim no source could settle does not
// become checkable, and a schema failure already spent its budget in the helper.
/** Translate verification errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof ClaimCitationError ||
    error instanceof ClaimNotVerifiableError ||
    error instanceof StructuredCompletionError ||
    error instanceof StructuredCompletionTruncatedError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
