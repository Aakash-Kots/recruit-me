import { githubWebhookEnvelopeSchema } from "@/lib/schemas";
import {
  GITHUB_WEBHOOK_DELIVERY_HEADER,
  GITHUB_WEBHOOK_EVENT_HEADER,
} from "../../constants/github-webhooks";
import type {
  ExtractDeliveryFactsInput,
  WebhookDeliveryFacts,
} from "../../types/webhooks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The envelope schema is incapable of rejecting an unfamiliar event, which is
// the point: a delivery lost to a strict schema is a delivery nobody can replay.
/** Read GitHub's delivery id, event, and ids off one request. */
export function extractGithubDeliveryFacts({
  headers,
  payload,
}: ExtractDeliveryFactsInput): WebhookDeliveryFacts | null {
  const deliveryId = headers.get(GITHUB_WEBHOOK_DELIVERY_HEADER);
  // The event name only ever arrives in a header; the body never states it.
  const event = headers.get(GITHUB_WEBHOOK_EVENT_HEADER);
  if (!deliveryId || !event) return null;

  const parsed = githubWebhookEnvelopeSchema.safeParse(payload);
  if (!parsed.success) return null;

  return {
    deliveryId,
    event,
    action: parsed.data.action ?? null,
    // Stored as text like every other GitHub numeric id this app keeps.
    installationId:
      parsed.data.installation === undefined
        ? null
        : String(parsed.data.installation.id),
    repositoryGithubId:
      parsed.data.repository === undefined
        ? null
        : String(parsed.data.repository.id),
  };
}
