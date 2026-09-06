import { CAL_WEBHOOK_PROCESS_RETRIES } from "@/lib/constants/integrations";
import { INNGEST_EVENT_CAL_WEBHOOK_PROCESS } from "@/lib/constants/inngest-events";
import { WebhookDeliveryStatus } from "@/lib/enums/webhooks";
import { executeApplyCalBookingActivity } from "../../activities/calls/apply-cal-booking";
import { executeMarkCalDeliveryActivity } from "../../activities/calls/mark-delivery";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Keyed on the booking rather than the workspace: created, rescheduled and
// cancelled for one booking must never run against each other, while two
// candidates booking at once have nothing to do with each other.
/** Apply one logged Cal.com delivery to the booking it is about. */
export const processCalWebhookDeliveryFunction = inngest.createFunction(
  {
    id: "calls-process-cal-delivery",
    retries: CAL_WEBHOOK_PROCESS_RETRIES,
    concurrency: { key: "event.data.bookingUid", limit: 1 },
    onFailure: async ({ event, step }) => {
      const { webhookDeliveryId } = event.data.event.data;
      await step.run("mark-failed", () =>
        executeMarkCalDeliveryActivity({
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
  { event: INNGEST_EVENT_CAL_WEBHOOK_PROCESS },
  async ({ event, step }) => {
    const { webhookDeliveryId, organizationId } = event.data;

    const result = await step.run("apply-booking", () =>
      executeApplyCalBookingActivity({ webhookDeliveryId, organizationId }),
    );

    // A trigger this build has no opinion about, or one whose booking arrived
    // too late to matter, is recorded and ignored rather than failed: Cal.com
    // sends triggers nobody here subscribed to and none of them are errors.
    const status = result.applied
      ? WebhookDeliveryStatus.Processed
      : WebhookDeliveryStatus.Ignored;

    await step.run("mark-delivery", () =>
      executeMarkCalDeliveryActivity({
        webhookDeliveryId,
        status,
        expectedCurrentStatus: WebhookDeliveryStatus.Pending,
      }),
    );

    return { ...result, status };
  },
);
