import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";
import { GithubMemberAction } from "@/lib/enums/github-app";
import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import {
  markAssessmentRepositoryStatus,
  RepositoryKey,
} from "@/server/services/assessments/mark-assessment-repository-status";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { readWebhookRepositoryFacts } from "./read-webhook-repository-facts";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyMemberWebhookActivityInput = {
  webhookDeliveryId: string;
  action: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// A `member` `added` delivery is how the candidate's acceptance of the
// collaborator invite reaches the platform. Any other action, or a repository
// the platform did not provision, is a normal miss the caller marks ignored.
/** Move a provisioned repository to collaborator-accepted when the candidate joins. */
export async function executeApplyMemberWebhookActivity({
  webhookDeliveryId,
  action,
}: ApplyMemberWebhookActivityInput): Promise<boolean> {
  try {
    if (action !== GithubMemberAction.Added) return false;

    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    const facts = readWebhookRepositoryFacts(delivery.payload);
    if (facts === null) return false;

    const row = await markAssessmentRepositoryStatus({
      by: RepositoryKey.GithubRepoId,
      githubRepoId: facts.githubRepoId,
      status: AssessmentRepositoryStatus.CollaboratorAccepted,
    });

    return row !== null;
  } catch (error) {
    throw toInngestError(error);
  }
}
