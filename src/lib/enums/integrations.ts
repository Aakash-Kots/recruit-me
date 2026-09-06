// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `integration_provider` pgEnum in schema.ts. One value today, but
// an enum rather than a boolean because the table is keyed on it.
/** Which third-party service a workspace has connected. */
export enum IntegrationProvider {
  CalCom = "cal_com",
}

// Mirrors the `integration_status` pgEnum in schema.ts. Every scheduling
// feature keys off this rather than off CallLinkKind, which is only cosmetic.
/** Where a workspace's connection to a provider stands. */
export enum IntegrationStatus {
  /** Credentials accepted, but no booking has round-tripped yet. */
  PendingVerification = "pending_verification",
  Active = "active",
  /** The stored key stopped working; bookings still arrive, reconcile cannot run. */
  InvalidCredentials = "invalid_credentials",
  Disabled = "disabled",
}

// TS-only: which of the two setup stories the panel tells. Provisioning is
// best-effort, so both are reachable on a working connection.
/** Whether we registered the webhook ourselves or the operator must. */
export enum CalSetupMode {
  Provisioned = "provisioned",
  Manual = "manual",
}
