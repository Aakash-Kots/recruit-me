import { NonRetriableError } from "inngest";
import { ImportBatchNotFoundError } from "@/lib/errors/imports";
import { toInngestError as toGithubInngestError } from "../github/to-inngest-error";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A missing batch never reappears on retry; every other error an import activity
// throws comes from the GitHub client, so that translation is reused.
/** Translate an imports domain error into the Inngest error with the right retry policy. */
export function toInngestError(error: unknown): Error {
  if (error instanceof ImportBatchNotFoundError) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return toGithubInngestError(error);
}
