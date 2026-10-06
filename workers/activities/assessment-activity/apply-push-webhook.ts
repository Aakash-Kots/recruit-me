import { GITHUB_BRANCH_REF_PREFIX } from "@/lib/constants/github-app";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { githubPushDeliverySchema } from "@/lib/schemas";
import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import { db } from "@/server/db/client";
import { findAssessmentActivityContext } from "@/server/services/assessment-activity/helpers";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { ingestAssessmentCommits } from "./ingest-assessment-commits";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyPushWebhookActivityInput = {
  webhookDeliveryId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The walk runs inline rather than fanning out to its own event, so it stays
// inside the per-repository serialization the concurrency key exists for: a
// second function would hold no slot and could race the first.
/** Walk the pushed branch and store the commits it now holds. */
export async function executeApplyPushWebhookActivity({
  webhookDeliveryId,
}: ApplyPushWebhookActivityInput): Promise<boolean> {
  try {
    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    const parsed = githubPushDeliverySchema.safeParse(delivery.payload);
    if (!parsed.success) return false;

    // A tag push carries no branch history to walk, and a branch deletion has
    // nothing left to read: both are ignored rather than failed.
    const { ref, deleted, repository } = parsed.data;
    if (!ref.startsWith(GITHUB_BRANCH_REF_PREFIX) || deleted === true) {
      return false;
    }

    const context = await findAssessmentActivityContext({
      githubRepoId: String(repository.id),
      database: db,
    });
    if (context === null) return false;

    await ingestAssessmentCommits({
      context,
      qualifiedRef: ref,
      receivedAt: delivery.receivedAt,
    });
    await publishAssessmentActivitySignal({
      assessmentId: context.assessmentId,
      source: AssessmentActivitySignalSource.Github,
    });
    return true;
  } catch (error) {
    throw toInngestError(error);
  }
}
