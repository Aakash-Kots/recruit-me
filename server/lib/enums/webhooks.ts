// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Never stored: this is what the ingress decides about one request, which the
// route turns into a status code. `webhook_delivery.status` is a different fact.
/** How the shared webhook ingress handled one incoming request. */
export enum WebhookIngressOutcome {
  Accepted = "accepted",
  InvalidSignature = "invalid_signature",
  /** Required headers missing, or the body is not a JSON object. */
  Malformed = "malformed",
  Duplicate = "duplicate",
  /** A redelivery of a row still `pending`, so processing is re-triggered. */
  DuplicatePending = "duplicate_pending",
}
