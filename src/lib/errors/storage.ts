import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** A storage operation failed; wraps Supabase's untyped StorageError. */
export class StorageObjectError extends AppError {
  constructor(message = "Storage operation failed") {
    super("STORAGE_OBJECT_FAILED", message);
  }
}

/** The requested object is not in the bucket. */
export class StorageObjectNotFoundError extends AppError {
  constructor(message = "Stored object not found") {
    super("STORAGE_OBJECT_NOT_FOUND", message);
  }
}
