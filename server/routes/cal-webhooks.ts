import { Hono } from "hono";
import { INNGEST_EVENT_CAL_WEBHOOK_PROCESS } from "@/lib/constants/inngest-events";
import { WebhookProvider } from "@/lib/enums/webhooks";
import { readCalBooking } from "@/lib/helpers/cal/read-cal-booking";
import { collectActiveWebhookSecrets } from "@/lib/helpers/integrations/collect-active-webhook-secrets";
import { calWebhookEnvelopeSchema } from "@/lib/schemas";
import { openSecret } from "@/server/crypto/seal-secret";
import { findIntegrationByEndpointToken } from "@/server/services/integrations/helpers";
import { db } from "@/server/db/client";
import { inngest } from "../../workers/workflows/functions";
import {
  CAL_ENDPOINT_TOKEN_PATTERN,
  CAL_WEBHOOK_SIGNATURE_HEADER,
  CAL_WEBHOOK_SIGNATURE_PREFIX,
} from "../lib/constants/cal-webhooks";
import { WebhookIngressOutcome } from "../lib/enums/webhooks";
import { buildCalDeliveryId } from "../lib/helpers/cal-webhooks/build-delivery-id";
import { buildCalDeliveryFactsExtractor } from "../lib/helpers/cal-webhooks/extract-delivery-facts";
import { logWebhookDelivery } from "../lib/helpers/webhooks/log-delivery";

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// One path per workspace rather than one shared path, because the signing
// secret is per workspace: there is nothing else in a Cal.com delivery that
// says which workspace it belongs to. No authMiddleware and no zValidator —
// the signature is the authentication, and parsing first would consume the
// body the signature is computed over.
/** Cal.com's per-workspace webhook ingress: verify, log, then queue processing. */
export const calWebhookRoutes = new Hono().post(
  "/:endpointToken",
  async (c) => {
    const endpointToken = c.req.param("endpointToken");
    // Shape-checked before the database is touched, so scanning for open
    // webhook paths costs a regex rather than a query.
    if (!CAL_ENDPOINT_TOKEN_PATTERN.test(endpointToken)) {
      return c.json(
        { error: { code: "UNKNOWN_ENDPOINT", message: "No such endpoint" } },
        404,
      );
    }

    const integration = await findIntegrationByEndpointToken({
      endpointToken,
      database: db,
    });
    if (!integration) {
      return c.json(
        { error: { code: "UNKNOWN_ENDPOINT", message: "No such endpoint" } },
        404,
      );
    }

    // c.req.text() rather than c.req.raw.text(): Hono caches the former, so the
    // body stays readable, while the latter consumes the stream once.
    const rawBody = await c.req.text();
    const deliveryId = buildCalDeliveryId({ endpointToken, rawBody });

    const { outcome, webhookDeliveryId } = await logWebhookDelivery({
      headers: c.req.raw.headers,
      rawBody,
      config: {
        provider: WebhookProvider.CalCom,
        signatureHeader: CAL_WEBHOOK_SIGNATURE_HEADER,
        signaturePrefix: CAL_WEBHOOK_SIGNATURE_PREFIX,
        // Both secrets during a rotation window: Cal.com never redelivers, so a
        // booking signed with the outgoing one would otherwise be lost.
        secrets: collectActiveWebhookSecrets({
          currentSecret: openSecret(integration.sealedWebhookSecret),
          previousSecret:
            integration.sealedPreviousWebhookSecret === null
              ? null
              : openSecret(integration.sealedPreviousWebhookSecret),
          previousSecretExpiresAt: integration.previousWebhookSecretExpiresAt,
          now: new Date(),
        }),
        extractDeliveryFacts: buildCalDeliveryFactsExtractor({ deliveryId }),
      },
    });

    if (outcome === WebhookIngressOutcome.InvalidSignature) {
      return c.json(
        { error: { code: "INVALID_SIGNATURE", message: "Bad signature" } },
        401,
      );
    }
    if (outcome === WebhookIngressOutcome.Malformed) {
      return c.json(
        { error: { code: "MALFORMED_DELIVERY", message: "Unusable delivery" } },
        400,
      );
    }
    // Already processed, so there is nothing left to queue.
    if (
      outcome === WebhookIngressOutcome.Duplicate ||
      webhookDeliveryId === null
    ) {
      return c.json({ data: { accepted: false } }, 200);
    }

    // The uid is the concurrency key, so created, rescheduled and cancelled for
    // one booking never run against each other. A body whose booking could not
    // be read falls back to the delivery id, which serializes it alone.
    const envelope = calWebhookEnvelopeSchema.safeParse(JSON.parse(rawBody));
    const booking = envelope.success ? readCalBooking(envelope.data) : null;

    await inngest.send({
      id: `cal-webhook-${deliveryId}`,
      name: INNGEST_EVENT_CAL_WEBHOOK_PROCESS,
      data: {
        webhookDeliveryId,
        organizationId: integration.organizationId,
        bookingUid: booking?.uid ?? deliveryId,
      },
    });

    return c.json({ data: { accepted: true } }, 202);
  },
);
