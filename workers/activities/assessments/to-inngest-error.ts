import { NonRetriableError } from "inngest";
import { AssessmentFollowUpNotFoundError } from "@/lib/errors/assessment-follow-ups";
import {
  AssessmentGithubNotLinkedError,
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  AssessmentProvisioningError,
} from "@/lib/errors/assessments";
import { NotFoundError, ValidationError } from "@/lib/errors/common";
import {
  GithubResourceNotFoundError,
  GithubRestError,
  GithubTokenInvalidError,
} from "@/lib/errors/github";
import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Rate limits and transient GitHub failures deliberately fall through to a
// retry: they are the failures a later attempt fixes. Everything permanent — a
// missing brief, an unlinked account, a revoked token, a denied permission —
// becomes non-retriable so the run fails fast into its guarded onFailure.
/** Translate provisioning and webhook errors into Inngest's retry policy. */
export function toInngestError(error: unknown): Error {
  if (
    error instanceof AssessmentNotFoundError ||
    error instanceof AssessmentFollowUpNotFoundError ||
    error instanceof AssessmentInvalidTransitionError ||
    error instanceof AssessmentGithubNotLinkedError ||
    error instanceof AssessmentProvisioningError ||
    error instanceof WebhookDeliveryNotFoundError ||
    error instanceof GithubResourceNotFoundError ||
    error instanceof GithubRestError ||
    error instanceof GithubTokenInvalidError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    return new NonRetriableError(error.message, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
