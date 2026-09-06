import { WebhookDeliveryStatus } from "@/lib/enums/webhooks";
import type { WebhookDeliveryPayload } from "@/lib/types/webhooks";
import { recordWebhookDelivery } from "@/server/services/webhooks/record-delivery";
import { WebhookIngressOutcome } from "../../enums/webhooks";
import type {
  LogWebhookDeliveryInput,
  LogWebhookDeliveryResult,
} from "../../types/webhooks";
import { verifyWebhookSignature } from "./verify-signature";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parseJsonObject(rawBody: string): WebhookDeliveryPayload | null {
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as WebhookDeliveryPayload;
  } catch {
    return null;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Takes headers and a body rather than a Hono Context so it is testable without
// a request, and reusable from a differently shaped route. It deliberately does
// not queue processing: the event name is per-provider and typed against the
// Inngest event record, so the route sends.
/** Verify a webhook and log it, before anything looks at what it says. */
export async function logWebhookDelivery({
  headers,
  rawBody,
  config,
}: LogWebhookDeliveryInput): Promise<LogWebhookDeliveryResult> {
  // Verified before the headers are even read, so an unsigned request can never
  // influence what gets written. Every secret is a real HMAC either way, so a
  // request that matches the first is not answered measurably faster.
  const signature = headers.get(config.signatureHeader);
  const isSigned = config.secrets
    .map((secret) =>
      verifyWebhookSignature({
        rawBody,
        secret,
        signature,
        prefix: config.signaturePrefix,
      }),
    )
    .includes(true);
  if (!isSigned) {
    return {
      outcome: WebhookIngressOutcome.InvalidSignature,
      webhookDeliveryId: null,
    };
  }

  const payload = parseJsonObject(rawBody);
  if (payload === null) {
    return { outcome: WebhookIngressOutcome.Malformed, webhookDeliveryId: null };
  }

  const facts = config.extractDeliveryFacts({ headers, payload });
  if (facts === null) {
    return { outcome: WebhookIngressOutcome.Malformed, webhookDeliveryId: null };
  }

  const recorded = await recordWebhookDelivery({
    provider: config.provider,
    payload,
    ...facts,
  });

  // A duplicate still sitting at pending means the first attempt died before it
  // queued processing, so the caller is told to send again.
  if (recorded.wasInserted) {
    return {
      outcome: WebhookIngressOutcome.Accepted,
      webhookDeliveryId: recorded.webhookDeliveryId,
    };
  }
  return {
    outcome:
      recorded.status === WebhookDeliveryStatus.Pending
        ? WebhookIngressOutcome.DuplicatePending
        : WebhookIngressOutcome.Duplicate,
    webhookDeliveryId: recorded.webhookDeliveryId,
  };
}
