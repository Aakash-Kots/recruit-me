import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";
import { GithubRepositoryAction } from "@/lib/enums/github-app";
import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import {
  markAssessmentRepositoryStatus,
  RepositoryKey,
} from "@/server/services/assessments/mark-assessment-repository-status";
import { renameAssessmentRepository } from "@/server/services/assessments/rename-assessment-repository";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { readWebhookRepositoryFacts } from "./read-webhook-repository-facts";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyRepositoryWebhookActivityInput = {
  webhookDeliveryId: string;
  action: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Only archive and rename are acted on here; PR 07 promotes the richer handling.
// Any other action, or a repository the platform did not provision, is a normal
// miss the caller marks ignored rather than a run to fail.
/** Track an archive or rename of a provisioned assessment repository. */
export async function executeApplyRepositoryWebhookActivity({
  webhookDeliveryId,
  action,
}: ApplyRepositoryWebhookActivityInput): Promise<boolean> {
  try {
    if (
      action !== GithubRepositoryAction.Archived &&
      action !== GithubRepositoryAction.Renamed
    ) {
      return false;
    }

    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    const facts = readWebhookRepositoryFacts(delivery.payload);
    if (facts === null) return false;

    if (action === GithubRepositoryAction.Archived) {
      const row = await markAssessmentRepositoryStatus({
        by: RepositoryKey.GithubRepoId,
        githubRepoId: facts.githubRepoId,
        status: AssessmentRepositoryStatus.Archived,
      });
      return row !== null;
    }

    const renamed = await renameAssessmentRepository({
      githubRepoId: facts.githubRepoId,
      fullName: facts.fullName,
    });
    return renamed !== null;
  } catch (error) {
    throw toInngestError(error);
  }
}
