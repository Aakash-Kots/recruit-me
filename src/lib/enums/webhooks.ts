// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `webhook_provider` pgEnum. One delivery table serves every signed
// ingress, so the recovery sweep and retention purge are written once.
/** Who sent a logged webhook delivery. */
export enum WebhookProvider {
  Github = "github",
  CalCom = "cal_com",
}

/** Mirrors the `webhook_delivery_status` pgEnum. */
export enum WebhookDeliveryStatus {
  Pending = "pending",
  Processed = "processed",
  /** Verified and logged, but nothing in this platform acts on it. */
  Ignored = "ignored",
  Failed = "failed",
}
