import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { toAssessmentPullRequest } from "@/lib/helpers/assessments/to-assessment-pull-request";
import { githubPullRequestDeliverySchema } from "@/lib/schemas";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import { db } from "@/server/db/client";
import { findAssessmentActivityContext } from "@/server/services/assessment-activity/helpers";
import { upsertAssessmentPullRequest } from "@/server/services/assessment-activity/upsert-pull-request";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyPullRequestWebhookActivityInput = {
  webhookDeliveryId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Deliberately unfiltered by action: every one carries the full current object,
// the upsert is idempotent, and filtering would drop `ready_for_review` and
// `converted_to_draft`, which move isDraft and so move the counted set.
/** Store the pull request exactly as the delivery currently describes it. */
export async function executeApplyPullRequestWebhookActivity({
  webhookDeliveryId,
}: ApplyPullRequestWebhookActivityInput): Promise<boolean> {
  try {
    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    const parsed = githubPullRequestDeliverySchema.safeParse(delivery.payload);
    if (!parsed.success) return false;

    const context = await findAssessmentActivityContext({
      githubRepoId: String(parsed.data.repository.id),
      database: db,
    });
    if (context === null) return false;

    const written = await upsertAssessmentPullRequest({
      assessmentRepositoryId: context.assessmentRepositoryId,
      pullRequest: toAssessmentPullRequest(parsed.data.pull_request),
    });

    if (written === null) return false;

    await publishAssessmentActivitySignal({
      assessmentId: context.assessmentId,
      source: AssessmentActivitySignalSource.Github,
    });
    return true;
  } catch (error) {
    throw toInngestError(error);
  }
}
