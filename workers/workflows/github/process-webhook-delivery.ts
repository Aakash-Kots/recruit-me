import {
  GITHUB_WEBHOOK_PROCESS_CONCURRENCY_LIMIT,
  GITHUB_WEBHOOK_PROCESS_RETRIES,
} from "@/lib/constants/github-app";
import { INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS } from "@/lib/constants/inngest-events";
import { GithubWebhookEvent } from "@/lib/enums/github-app";
import { WebhookDeliveryStatus } from "@/lib/enums/webhooks";
import { executeApplyCheckRunWebhookActivity } from "../../activities/assessment-activity/apply-check-run-webhook";
import { executeApplyCheckSuiteWebhookActivity } from "../../activities/assessment-activity/apply-check-suite-webhook";
import { executeApplyPullRequestReviewWebhookActivity } from "../../activities/assessment-activity/apply-pull-request-review-webhook";
import { executeApplyPullRequestWebhookActivity } from "../../activities/assessment-activity/apply-pull-request-webhook";
import { executeApplyPushWebhookActivity } from "../../activities/assessment-activity/apply-push-webhook";
import { executeApplyMemberWebhookActivity } from "../../activities/assessments/apply-member-webhook";
import { executeApplyRepositoryWebhookActivity } from "../../activities/assessments/apply-repository-webhook";
import { executeLoadDeliveryActivity } from "../../activities/github-app/load-delivery";
import { executeMarkDeliveryActivity } from "../../activities/github-app/mark-delivery";
import { executeSyncInstallationActivity } from "../../activities/github-app/sync-installation";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Installation, member, repository and the five activity events are acted on;
// everything else is recorded and marked ignored rather than dropped. The
// per-repository key serializes one repository's deliveries so a push's commit
// walk and the check runs it triggers cannot interleave their writes.
/** Apply one logged GitHub delivery to the installation, repository, or assessment. */
export const processGithubWebhookDeliveryFunction = inngest.createFunction(
  {
    id: "github-process-webhook-delivery",
    retries: GITHUB_WEBHOOK_PROCESS_RETRIES,
    concurrency: [
      { key: "event.data.concurrencyKey", limit: 1 },
      { limit: GITHUB_WEBHOOK_PROCESS_CONCURRENCY_LIMIT },
    ],
    onFailure: async ({ event, step }) => {
      const { webhookDeliveryId } = event.data.event.data;
      await step.run("mark-failed", () =>
        executeMarkDeliveryActivity({
          webhookDeliveryId,
          status: WebhookDeliveryStatus.Failed,
          error: event.data.error.message,
          // Only a delivery still pending may be failed: this handler has its
          // own retries, so a late failure could overwrite a completed run.
          expectedCurrentStatus: WebhookDeliveryStatus.Pending,
        }),
      );
    },
  },
  { event: INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS },
  async ({ event, step }) => {
    const { webhookDeliveryId } = event.data;

    const routing = await step.run("load-delivery", () =>
      executeLoadDeliveryActivity({ webhookDeliveryId }),
    );

    // One branch runs per delivery, and each step id is named for its event, so
    // the ids stay stable across replays.
    let wasApplied = false;
    switch (routing.event) {
      case GithubWebhookEvent.Installation:
        if (routing.installationId !== null) {
          wasApplied = await step.run("sync-installation", () =>
            executeSyncInstallationActivity({
              webhookDeliveryId,
              // Narrowed above, which the closure cannot carry through.
              installationId: routing.installationId ?? "",
              action: routing.action,
            }),
          );
        }
        break;
      case GithubWebhookEvent.Member:
        wasApplied = await step.run("apply-member", () =>
          executeApplyMemberWebhookActivity({
            webhookDeliveryId,
            action: routing.action,
          }),
        );
        break;
      case GithubWebhookEvent.Repository:
        wasApplied = await step.run("apply-repository", () =>
          executeApplyRepositoryWebhookActivity({
            webhookDeliveryId,
            action: routing.action,
          }),
        );
        break;
      case GithubWebhookEvent.Push:
        wasApplied = await step.run("apply-push", () =>
          executeApplyPushWebhookActivity({ webhookDeliveryId }),
        );
        break;
      case GithubWebhookEvent.PullRequest:
        wasApplied = await step.run("apply-pull-request", () =>
          executeApplyPullRequestWebhookActivity({ webhookDeliveryId }),
        );
        break;
      case GithubWebhookEvent.PullRequestReview:
        wasApplied = await step.run("apply-pull-request-review", () =>
          executeApplyPullRequestReviewWebhookActivity({ webhookDeliveryId }),
        );
        break;
      case GithubWebhookEvent.CheckRun:
        wasApplied = await step.run("apply-check-run", () =>
          executeApplyCheckRunWebhookActivity({ webhookDeliveryId }),
        );
        break;
      case GithubWebhookEvent.CheckSuite:
        wasApplied = await step.run("apply-check-suite", () =>
          executeApplyCheckSuiteWebhookActivity({
            webhookDeliveryId,
            action: routing.action,
          }),
        );
        break;
      default:
        break;
    }

    // An installation nobody here connected is a delivery to ignore, not a run
    // to fail: GitHub sends events for every installation of the App.
    const status = wasApplied
      ? WebhookDeliveryStatus.Processed
      : WebhookDeliveryStatus.Ignored;

    await step.run("mark-delivery", () =>
      executeMarkDeliveryActivity({
        webhookDeliveryId,
        status,
        expectedCurrentStatus: WebhookDeliveryStatus.Pending,
      }),
    );

    return { event: routing.event, action: routing.action, status };
  },
);
