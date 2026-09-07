// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `github_import_batch_status` pgEnum in schema.ts.
/** Where one admin submission of GitHub logins is in its life. */
export enum GithubImportBatchStatus {
  Pending = "pending",
  Running = "running",
  // Every item reached a terminal state, not that every item succeeded.
  Completed = "completed",
  // The batch could not run at all, which is the one status its items cannot
  // derive: a batch that never started has nothing to aggregate.
  Failed = "failed",
}

// Mirrors the `github_import_item_status` pgEnum in schema.ts.
/** What became of one login within a batch. */
export enum GithubImportItemStatus {
  Pending = "pending",
  Running = "running",
  Imported = "imported",
  // A login already on the platform. Distinct from Failed on purpose: re-running
  // a list is expected to skip, and conflating the two makes a clean run look broken.
  Skipped = "skipped",
  Failed = "failed",
}
