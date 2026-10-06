import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { toAssessmentCheckRun } from "@/lib/helpers/assessments/to-assessment-check-run";
import { githubCheckRunDeliverySchema } from "@/lib/schemas";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import { db } from "@/server/db/client";
import { findAssessmentActivityContext } from "@/server/services/assessment-activity/helpers";
import { upsertAssessmentCheckRuns } from "@/server/services/assessment-activity/upsert-check-run";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyCheckRunWebhookActivityInput = {
  webhookDeliveryId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Every action is stored, queued and completed alike: the verdict reads a run's
// status as well as its conclusion, so a queued re-run has to be visible.
/** Store the one check run a `check_run` delivery carries. */
export async function executeApplyCheckRunWebhookActivity({
  webhookDeliveryId,
}: ApplyCheckRunWebhookActivityInput): Promise<boolean> {
  try {
    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    const parsed = githubCheckRunDeliverySchema.safeParse(delivery.payload);
    if (!parsed.success) return false;

    const context = await findAssessmentActivityContext({
      githubRepoId: String(parsed.data.repository.id),
      database: db,
    });
    if (context === null) return false;

    await upsertAssessmentCheckRuns({
      assessmentRepositoryId: context.assessmentRepositoryId,
      checkRuns: [toAssessmentCheckRun(parsed.data.check_run)],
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
