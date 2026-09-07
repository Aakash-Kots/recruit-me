import { NonRetriableError } from "inngest";
import { ImportBatchNotFoundError } from "@/lib/errors/imports";
import { toInngestError as toGithubInngestError } from "../github/to-inngest-error";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A missing batch will never appear on retry, so it gets its own case; every
// other error an import activity can throw originates from the GitHub client
// that import-github-login calls, so that translation is reused rather than
// duplicated here.
/** Translate an imports domain error into the Inngest error with the right retry policy. */
export function toInngestError(error: unknown): Error {
  if (error instanceof ImportBatchNotFoundError) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return toGithubInngestError(error);
}
