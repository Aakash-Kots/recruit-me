import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { toAssessmentPullRequestReview } from "@/lib/helpers/assessments/to-assessment-review";
import { githubPullRequestReviewDeliverySchema } from "@/lib/schemas";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import { db } from "@/server/db/client";
import { findAssessmentActivityContext } from "@/server/services/assessment-activity/helpers";
import { upsertAssessmentReview } from "@/server/services/assessment-activity/upsert-review";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyPullRequestReviewWebhookActivityInput = {
  webhookDeliveryId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// False rather than a throw when the pull request has not arrived yet: the
// delivery is marked ignored and the reconcile backfills both together.
/** Store one submitted review against the pull request it belongs to. */
export async function executeApplyPullRequestReviewWebhookActivity({
  webhookDeliveryId,
}: ApplyPullRequestReviewWebhookActivityInput): Promise<boolean> {
  try {
    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    const parsed = githubPullRequestReviewDeliverySchema.safeParse(
      delivery.payload,
    );
    if (!parsed.success) return false;

    const context = await findAssessmentActivityContext({
      githubRepoId: String(parsed.data.repository.id),
      database: db,
    });
    if (context === null) return false;

    const review = toAssessmentPullRequestReview({
      review: parsed.data.review,
      pullRequestNumber: parsed.data.pull_request.number,
    });
    if (review === null) return false;

    const written = await upsertAssessmentReview({
      assessmentRepositoryId: context.assessmentRepositoryId,
      review,
    });
    if (!written) return false;

    await publishAssessmentActivitySignal({
      assessmentId: context.assessmentId,
      source: AssessmentActivitySignalSource.Github,
    });
    return true;
  } catch (error) {
    throw toInngestError(error);
  }
}
