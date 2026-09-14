import { NonRetriableError } from "inngest";
import {
  LlmProviderUnavailableError,
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  ReasoningSnapshotSequenceConflictError,
  SandboxConfigurationError,
  SandboxGoneError,
  WorkbenchNotOpenableError,
} from "@/lib/errors/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A provisioning failure is transient — the provider is busy or slow — so it
// falls through to a retry. A misconfigured key, a missing assessment, or a box
// the provider has already forgotten is permanent and fails fast instead. So is
// a judge response that failed its schema or hit the output ceiling: the same
// input reproduces it, while a rate limit is left to Inngest's backoff.
/** Translate workbench errors into Inngest's retry policy. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof AssessmentNotFoundError ||
    error instanceof WorkbenchNotOpenableError ||
    error instanceof SandboxConfigurationError ||
    error instanceof SandboxGoneError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError ||
    error instanceof StructuredCompletionError ||
    error instanceof StructuredCompletionTruncatedError ||
    error instanceof LlmProviderUnavailableError ||
    error instanceof ReasoningSnapshotSequenceConflictError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
