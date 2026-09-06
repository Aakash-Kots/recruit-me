import { GITHUB_WEBHOOK_PROCESS_RETRIES } from "@/lib/constants/github-app";
import { INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS } from "@/lib/constants/inngest-events";
import { GithubWebhookEvent } from "@/lib/enums/github-app";
import { WebhookDeliveryStatus } from "@/lib/enums/webhooks";
import { executeApplyMemberWebhookActivity } from "../../activities/assessments/apply-member-webhook";
import { executeApplyRepositoryWebhookActivity } from "../../activities/assessments/apply-repository-webhook";
import { executeLoadDeliveryActivity } from "../../activities/github-app/load-delivery";
import { executeMarkDeliveryActivity } from "../../activities/github-app/mark-delivery";
import { executeSyncInstallationActivity } from "../../activities/github-app/sync-installation";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Installation, member, and repository deliveries are acted on; everything else
// is recorded and marked ignored rather than dropped. A member acceptance moves
// an assessment repository to collaborator-accepted; an archive or rename tracks
// its new state.
/** Apply one logged GitHub delivery to the installation or repository it belongs to. */
export const processGithubWebhookDeliveryFunction = inngest.createFunction(
  {
    id: "github-process-webhook-delivery",
    retries: GITHUB_WEBHOOK_PROCESS_RETRIES,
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

    // One branch runs per delivery, so the step ids stay stable across replays.
    const wasApplied =
      routing.event === GithubWebhookEvent.Installation &&
      routing.installationId !== null
        ? await step.run("sync-installation", () =>
            executeSyncInstallationActivity({
              webhookDeliveryId,
              // Narrowed above, which the closure cannot carry through.
              installationId: routing.installationId ?? "",
              action: routing.action,
            }),
          )
        : routing.event === GithubWebhookEvent.Member
          ? await step.run("apply-member", () =>
              executeApplyMemberWebhookActivity({
                webhookDeliveryId,
                action: routing.action,
              }),
            )
          : routing.event === GithubWebhookEvent.Repository
            ? await step.run("apply-repository", () =>
                executeApplyRepositoryWebhookActivity({
                  webhookDeliveryId,
                  action: routing.action,
                }),
              )
            : false;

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
