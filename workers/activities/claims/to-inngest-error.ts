import { NonRetriableError } from "inngest";
import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import {
  ClaimGroundingError,
  ClaimSourceChangedError,
} from "@/lib/errors/claims";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import { ResumeSupersededError } from "@/lib/errors/resume";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Retrying these repeats identical work: a superseded resume does not become
// active again, and a schema failure already spent its budget in the helper.
/** Translate claim errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof ClaimGroundingError ||
    error instanceof ClaimSourceChangedError ||
    error instanceof ResumeSupersededError ||
    error instanceof StructuredCompletionError ||
    error instanceof StructuredCompletionTruncatedError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
