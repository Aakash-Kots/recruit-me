import { GithubCheckSuiteAction } from "@/lib/enums/github-app";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import { toAssessmentCheckRun } from "@/lib/helpers/assessments/to-assessment-check-run";
import {
  githubCheckRunObjectSchema,
  githubCheckSuiteDeliverySchema,
} from "@/lib/schemas";
import { db } from "@/server/db/client";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { findAssessmentActivityContext } from "@/server/services/assessment-activity/helpers";
import { upsertAssessmentCheckRuns } from "@/server/services/assessment-activity/upsert-check-run";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyCheckSuiteWebhookActivityInput = {
  webhookDeliveryId: string;
  action: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// A suite payload carries no runs at all, only the id to fetch them by, which
// is why this cannot share the `check_run` handler. Only `completed` is acted
// on: an earlier action would fetch a suite whose runs are still arriving one
// `check_run` delivery at a time.
/** Backfill every run of a completed check suite, which its payload omits. */
export async function executeApplyCheckSuiteWebhookActivity({
  webhookDeliveryId,
  action,
}: ApplyCheckSuiteWebhookActivityInput): Promise<boolean> {
  try {
    if (action !== GithubCheckSuiteAction.Completed) return false;

    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    const parsed = githubCheckSuiteDeliverySchema.safeParse(delivery.payload);
    if (!parsed.success) return false;

    const context = await findAssessmentActivityContext({
      githubRepoId: String(parsed.data.repository.id),
      database: db,
    });
    if (context === null) return false;

    const octokit = await createInstallationOctokit({
      installationId: context.installationId,
      repositoryNames: [context.repositoryName],
    });

    const runs = await octokit
      .paginate(octokit.checks.listForSuite, {
        owner: context.ownerLogin,
        repo: context.repositoryName,
        check_suite_id: parsed.data.check_suite.id,
      })
      .catch((error: unknown) => {
        throw toGithubRestError(error);
      });

    // Through the same schema as the webhook path, so one mapper covers both
    // sources and a shape change is caught in one place.
    const checkRuns = runs.flatMap((run) => {
      const checkRun = githubCheckRunObjectSchema.safeParse(run);
      return checkRun.success ? [toAssessmentCheckRun(checkRun.data)] : [];
    });

    await upsertAssessmentCheckRuns({
      assessmentRepositoryId: context.assessmentRepositoryId,
      checkRuns,
    });
    if (checkRuns.length === 0) return false;

    await publishAssessmentActivitySignal({
      assessmentId: context.assessmentId,
      source: AssessmentActivitySignalSource.Github,
    });
    return true;
  } catch (error) {
    throw toInngestError(error);
  }
}
