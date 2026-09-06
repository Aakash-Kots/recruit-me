import { Hono } from "hono";
import { env } from "@/env";
import { INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS } from "@/lib/constants/inngest-events";
import { WebhookProvider } from "@/lib/enums/webhooks";
import { inngest } from "../../workers/workflows/functions";
import {
  GITHUB_WEBHOOK_DELIVERY_HEADER,
  GITHUB_WEBHOOK_DELIVERY_KEY_PREFIX,
  GITHUB_WEBHOOK_REPOSITORY_KEY_PREFIX,
  GITHUB_WEBHOOK_SIGNATURE_HEADER,
  GITHUB_WEBHOOK_SIGNATURE_PREFIX,
} from "../lib/constants/github-webhooks";
import { WebhookIngressOutcome } from "../lib/enums/webhooks";
import { extractGithubDeliveryFacts } from "../lib/helpers/github-webhooks/extract-delivery-facts";
import { logWebhookDelivery } from "../lib/helpers/webhooks/log-delivery";
import type { WebhookIngressConfig } from "../lib/types/webhooks";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const GITHUB_INGRESS_CONFIG: WebhookIngressConfig = {
  provider: WebhookProvider.Github,
  signatureHeader: GITHUB_WEBHOOK_SIGNATURE_HEADER,
  signaturePrefix: GITHUB_WEBHOOK_SIGNATURE_PREFIX,
  secret: env.GITHUB_APP_WEBHOOK_SECRET,
  extractDeliveryFacts: extractGithubDeliveryFacts,
};

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// No authMiddleware: the signature is the authentication. No zValidator either
// — it parses before the handler runs and would consume the body the signature
// is computed over. The CORS middleware on /api/* is a no-op here, since GitHub
// sends no Origin header.
/** GitHub's webhook ingress: verify, log, then queue processing. */
export const githubWebhookRoutes = new Hono().post("/", async (c) => {
  // c.req.text() rather than c.req.raw.text(): Hono caches the former, so the
  // body stays readable, while the latter consumes the stream once.
  const rawBody = await c.req.text();

  const { outcome, webhookDeliveryId, facts } = await logWebhookDelivery({
    headers: c.req.raw.headers,
    rawBody,
    config: GITHUB_INGRESS_CONFIG,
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
  if (outcome === WebhookIngressOutcome.Duplicate || webhookDeliveryId === null) {
    return c.json({ data: { accepted: false } }, 200);
  }

  // Two pushes to one repository must not walk its history concurrently, so the
  // key the processor serializes on travels on the event: a concurrency
  // expression can read event data and nothing else.
  const concurrencyKey =
    facts?.repositoryGithubId != null
      ? `${GITHUB_WEBHOOK_REPOSITORY_KEY_PREFIX}${facts.repositoryGithubId}`
      : `${GITHUB_WEBHOOK_DELIVERY_KEY_PREFIX}${webhookDeliveryId}`;

  // The event id is GitHub's delivery id because that is the dedup key an
  // operator sees in both systems; the payload is the row's own id, since the
  // delivery id is only unique per provider on a shared table.
  await inngest.send({
    id: `github-webhook-${c.req.header(GITHUB_WEBHOOK_DELIVERY_HEADER)}`,
    name: INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS,
    data: { webhookDeliveryId, concurrencyKey },
  });

  return c.json({ data: { accepted: true } }, 202);
});
