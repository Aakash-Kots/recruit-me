import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import { readCalBooking } from "@/lib/helpers/cal/read-cal-booking";
import { calWebhookEnvelopeSchema } from "@/lib/schemas";
import { ingestBooking } from "@/server/services/calls/ingest-booking";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyCalBookingActivityInput = {
  webhookDeliveryId: string;
  organizationId: string;
};

type ApplyCalBookingActivityResult = {
  callId: string | null;
  unmatchedBookingId: string | null;
  applied: boolean;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The payload is read here and never returned: Inngest caps the sum of every
// step output in a run at 4 MiB, and ids are all the workflow decides on.
/** Apply one logged Cal.com delivery to the workspace it was posted to. */
export async function executeApplyCalBookingActivity({
  webhookDeliveryId,
  organizationId,
}: ApplyCalBookingActivityInput): Promise<ApplyCalBookingActivityResult> {
  try {
    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    const envelope = calWebhookEnvelopeSchema.safeParse(delivery.payload);
    const booking = envelope.success ? readCalBooking(envelope.data) : null;
    if (!envelope.success || booking === null) {
      return { callId: null, unmatchedBookingId: null, applied: false };
    }

    // Cal.com's own timestamp where it sent one, so a delivery that overtakes
    // an earlier one is ordered by when it happened rather than when it landed.
    const sentAt = envelope.data.createdAt
      ? new Date(envelope.data.createdAt)
      : null;
    const occurredAt =
      sentAt && !Number.isNaN(sentAt.getTime()) ? sentAt : delivery.receivedAt;

    return await ingestBooking({
      organizationId,
      triggerEvent: delivery.event,
      booking,
      payload: delivery.payload,
      webhookDeliveryId,
      occurredAt,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
