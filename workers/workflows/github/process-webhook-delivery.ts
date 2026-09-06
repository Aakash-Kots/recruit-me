import { GITHUB_WEBHOOK_PROCESS_RETRIES } from "@/lib/constants/github-app";
import { INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS } from "@/lib/constants/inngest-events";
import { GithubWebhookEvent } from "@/lib/enums/github-app";
import { WebhookDeliveryStatus } from "@/lib/enums/webhooks";
import { executeLoadDeliveryActivity } from "../../activities/github-app/load-delivery";
import { executeMarkDeliveryActivity } from "../../activities/github-app/mark-delivery";
import { executeSyncInstallationActivity } from "../../activities/github-app/sync-installation";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Only `installation` is acted on. Everything else is recorded and marked
// ignored rather than dropped, so the events assessment repositories will need
// are already flowing through a pipe that works before anything reads them.
/** Apply one logged GitHub delivery to the installation it belongs to. */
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

    const isHandled =
      routing.event === GithubWebhookEvent.Installation &&
      routing.installationId !== null;

    const wasApplied = isHandled
      ? await step.run("sync-installation", () =>
          executeSyncInstallationActivity({
            webhookDeliveryId,
            // Narrowed by isHandled, which the closure cannot carry through.
            installationId: routing.installationId ?? "",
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
