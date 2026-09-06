import { NonRetriableError, RetryAfterError } from "inngest";
import {
  AssessmentActivityIngestionError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  GithubGraphqlError,
  GithubRateLimitError,
  GithubResourceNotFoundError,
  GithubRestError,
  GithubTokenInvalidError,
} from "@/lib/errors/github";
import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The union of the provisioning and the ingestion policies, because this domain
// does both: it applies webhooks like `assessments`, and it paginates GraphQL
// like `github`, which is what makes the rate-limit branch necessary here.
/** Translate assessment activity errors into Inngest's retry policy. */
export function toInngestError(error: unknown): Error {
  if (error instanceof GithubRateLimitError) {
    return new RetryAfterError(error.message, error.resetAt);
  }
  if (
    error instanceof AssessmentNotFoundError ||
    error instanceof AssessmentActivityIngestionError ||
    error instanceof WebhookDeliveryNotFoundError ||
    error instanceof GithubTokenInvalidError ||
    error instanceof GithubGraphqlError ||
    error instanceof GithubResourceNotFoundError ||
    error instanceof GithubRestError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
