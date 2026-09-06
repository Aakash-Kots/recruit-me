import type { WebhookProvider } from "@/lib/enums/webhooks";
import type { WebhookDeliveryPayload } from "@/lib/types/webhooks";
import type { WebhookIngressOutcome } from "../enums/webhooks";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What one provider's delivery says, once its envelope has been read. */
export type WebhookDeliveryFacts = {
  /** The provider's own id; unique per provider, not globally. */
  deliveryId: string;
  event: string;
  action: string | null;
  installationId: string | null;
  repositoryGithubId: string | null;
};

/** The headers and parsed body a facts extractor reads. */
export type ExtractDeliveryFactsInput = {
  headers: Headers;
  payload: WebhookDeliveryPayload;
};

// Parameterized on a signature prefix rather than a signature builder: one
// string covers the whole GitHub/Cal.com difference and keeps the HMAC in one
// place, where it can be tested once.
/** Everything the shared ingress needs to know about one provider. */
export type WebhookIngressConfig = {
  provider: WebhookProvider;
  signatureHeader: string;
  signaturePrefix: string;
  // A list rather than one value so a rotating secret can be accepted alongside
  // the one it replaces: Cal.com never redelivers, so a signature rejected
  // mid-rotation is a booking lost for good.
  secrets: readonly string[];
  /** Null when the delivery is missing something the row cannot be written without. */
  extractDeliveryFacts: (
    input: ExtractDeliveryFactsInput,
  ) => WebhookDeliveryFacts | null;
};

/** The raw request the ingress verifies and logs. */
export type LogWebhookDeliveryInput = {
  headers: Headers;
  /** Exactly as it arrived; a re-serialized object will not match the signature. */
  rawBody: string;
  config: WebhookIngressConfig;
};

/** How the request was handled, and which row it became. */
export type LogWebhookDeliveryResult = {
  outcome: WebhookIngressOutcome;
  webhookDeliveryId: string | null;
};
