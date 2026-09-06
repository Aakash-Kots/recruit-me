import { calWebhookEnvelopeSchema } from "@/lib/schemas";
import type {
  ExtractDeliveryFactsInput,
  WebhookDeliveryFacts,
} from "../../types/webhooks";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCalDeliveryFactsExtractorInput = {
  /** Derived from the body and the endpoint token, since Cal.com sends none. */
  deliveryId: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Closes over the delivery id because it is derived from the raw body and the
// path, neither of which the shared extractor signature carries. Only the
// trigger is required: a body this build cannot read is still logged and
// replayable rather than rejected at the door and lost, since Cal.com has no
// redelivery to fall back on.
/** Build the facts extractor for one Cal.com request. */
export function buildCalDeliveryFactsExtractor({
  deliveryId,
}: BuildCalDeliveryFactsExtractorInput) {
  return ({ payload }: ExtractDeliveryFactsInput): WebhookDeliveryFacts | null => {
    const parsed = calWebhookEnvelopeSchema.safeParse(payload);
    if (!parsed.success) return null;

    return {
      deliveryId,
      event: parsed.data.triggerEvent,
      // Cal.com's trigger already names the whole thing that happened, and it
      // has no installations or repositories to denormalize.
      action: null,
      installationId: null,
      repositoryGithubId: null,
    };
  };
}
