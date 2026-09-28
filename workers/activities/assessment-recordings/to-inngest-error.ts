import { NonRetriableError } from "inngest";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An upload window still open, or a storage call that failed, falls through to
// a retry: a later attempt fixes both. A deleted assessment never comes back.
/** Translate recording finalize and retention errors into Inngest's retry policy. */
export function toInngestError(error: unknown): Error {
  if (error instanceof AssessmentNotFoundError) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
