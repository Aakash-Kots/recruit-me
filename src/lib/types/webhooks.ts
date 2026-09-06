// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The whole body as the provider sent it, kept because replay after a processor
// bug reads from this table rather than from the provider.
/** A logged webhook body, stored verbatim and parsed by the processor. */
export type WebhookDeliveryPayload = Record<string, unknown>;
