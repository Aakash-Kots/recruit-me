import { NonRetriableError } from "inngest";
import { NotFoundError, ValidationError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// VoyageRequestError is deliberately absent: it covers rate limits and transient
// 5xx as well as bad input, and only the caller's per-item retry can tell them
// apart. Letting it retry costs one repeated request; blocking it loses the run.
/** Translate chunk errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (error instanceof NotFoundError || error instanceof ValidationError) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
