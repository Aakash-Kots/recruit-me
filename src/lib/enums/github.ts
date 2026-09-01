// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Lifecycle of a candidate's GitHub ingestion. */
export enum GithubSyncStatus {
  Pending = "pending",
  Syncing = "syncing",
  Synced = "synced",
  Failed = "failed",
}

/** GitHub GraphQL `errors[].type` values the client branches on. */
export enum GithubGraphqlErrorType {
  NotFound = "NOT_FOUND",
  Forbidden = "FORBIDDEN",
  RateLimited = "RATE_LIMITED",
  /** Our own fallback: GitHub omits `type` on some errors. */
  Unknown = "UNKNOWN",
}

/** Why a commit is discounted as evidence; a commit with no reason counts. */
export enum GithubCommitExclusionReason {
  /** Additions or changed files past the threshold — a vendor dump or a VCS migration. */
  BulkImport = "bulk_import",
  /** More commits in one day than a person plausibly authors. */
  ImplausibleCadence = "implausible_cadence",
}
