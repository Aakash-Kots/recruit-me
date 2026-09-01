import { NonRetriableError, RetryAfterError } from "inngest";
import { VOYAGE_RATE_LIMIT_RETRY_DELAY_MS } from "@/lib/constants/chunks";
import { VoyageRequestError } from "@/lib/errors/ai";
import { NotFoundError, ValidationError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A throttled embed is waited out rather than backed off: Voyage's window is
// per-minute, and exponential backoff would spend the run's whole retry budget
// inside it. Other Voyage failures fall through to an ordinary retry.
/** Translate chunk errors into the retry policy Inngest should apply. */
export function toInngestError(error: unknown): Error {
  if (error instanceof NotFoundError || error instanceof ValidationError) {
    return new NonRetriableError(error.message, { cause: error });
  }
  if (error instanceof VoyageRequestError && error.status === 429) {
    return new RetryAfterError(error.message, VOYAGE_RATE_LIMIT_RETRY_DELAY_MS);
  }
  return error instanceof Error ? error : new Error(String(error));
}
