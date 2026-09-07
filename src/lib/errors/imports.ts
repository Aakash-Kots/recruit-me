import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** A pasted submission parsed to zero valid GitHub logins. */
export class ImportBatchEmptyError extends AppError {
  constructor(message = "The submission contains no GitHub logins to import") {
    super("IMPORT_BATCH_EMPTY", message);
  }
}

/** A submission named more logins than one batch may hold. */
export class ImportBatchTooLargeError extends AppError {
  constructor(message = "The submission exceeds the maximum logins per batch") {
    super("IMPORT_BATCH_TOO_LARGE", message);
  }
}

/** The batch insert returned no row. */
export class ImportBatchProvisioningError extends AppError {
  constructor(message = "Could not create the import batch") {
    super("IMPORT_BATCH_PROVISIONING_FAILED", message);
  }
}

/** No batch matches the given id. */
export class ImportBatchNotFoundError extends AppError {
  constructor(message = "No import batch matches that id") {
    super("IMPORT_BATCH_NOT_FOUND", message);
  }
}

// Retrying mid-run would reset items the in-flight run has already listed, and
// its re-queued event is dropped by the singleton, stranding the batch.
/** The batch is still running, so its failures cannot be reopened yet. */
export class ImportBatchRunningError extends AppError {
  constructor(message = "Wait for this batch to finish before retrying it") {
    super("IMPORT_BATCH_RUNNING", message);
  }
}

// The unique index on github_account is the only thing that can reject a
// duplicate the moment it happens; the read-based check cannot see a profile
// whose account row has not been written yet.
/** Another profile already holds this GitHub identity. */
export class ImportedIdentityTakenError extends AppError {
  constructor(message = "That GitHub identity is already on the platform") {
    super("IMPORTED_IDENTITY_TAKEN", message);
  }
}

/** The imported profile insert returned no row. */
export class ImportedProfileProvisioningError extends AppError {
  constructor(message = "Could not create the imported candidate profile") {
    super("IMPORTED_PROFILE_PROVISIONING_FAILED", message);
  }
}
