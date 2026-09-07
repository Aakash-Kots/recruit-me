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
