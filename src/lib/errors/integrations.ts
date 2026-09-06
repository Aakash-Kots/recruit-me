import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** This workspace has not connected that provider. */
export class IntegrationNotFoundError extends AppError {
  constructor(message = "No connected integration") {
    super("INTEGRATION_NOT_FOUND", message);
  }
}

/** The provider rejected the stored key, so nothing can be read back from it. */
export class IntegrationCredentialsInvalidError extends AppError {
  constructor(message = "Cal.com rejected that API key") {
    super("INTEGRATION_CREDENTIALS_INVALID", message);
  }
}

// Reconnecting replaces the endpoint token, which silently breaks the webhook
// the workspace already registered, so this refuses rather than overwrites.
/** The workspace already has this provider connected. */
export class IntegrationAlreadyConnectedError extends AppError {
  constructor(message = "Cal.com is already connected to this workspace") {
    super("INTEGRATION_ALREADY_CONNECTED", message);
  }
}

// Almost always a rotated or mismatched INTEGRATION_ENCRYPTION_KEY rather than
// tampering, but the two are indistinguishable from here and both are fatal.
/** A stored credential could not be opened with the configured key. */
export class SecretDecryptionError extends AppError {
  constructor(message = "Stored credential could not be read") {
    super("SECRET_DECRYPTION_FAILED", message);
  }
}

// Distinct from a rejected key: the key is valid and the account is real, but
// this operation is not permitted. Provisioning falls back to manual setup on
// this and only this, because retrying a scope failure never succeeds.
/** The provider accepted the key but refused the operation. */
export class IntegrationScopeError extends AppError {
  constructor(message = "That Cal.com key is not allowed to manage webhooks") {
    super("INTEGRATION_SCOPE_DENIED", message);
  }
}

// Deleting something the provider no longer has is the desired end state, so
// callers that are removing an object treat this as success rather than failure.
/** The provider has no such object. */
export class IntegrationResourceMissingError extends AppError {
  constructor(message = "Cal.com has no such webhook") {
    super("INTEGRATION_RESOURCE_MISSING", message);
  }
}

/** Cal.com is rate-limiting or unavailable; the caller may retry. */
export class IntegrationUnavailableError extends AppError {
  constructor(message = "Cal.com is unavailable") {
    super("INTEGRATION_UNAVAILABLE", message);
  }
}
