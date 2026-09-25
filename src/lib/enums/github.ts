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

// Derived at read time from whether an `account` row exists, never stored, so
// unlike the enums above this one has no matching pgEnum.
/** Whether a candidate has a GitHub OAuth account attached at all. */
export enum GithubLinkState {
  NotLinked = "not_linked",
  Linked = "linked",
}

/** Why a commit is discounted as evidence; a commit with no reason counts. */
export enum GithubCommitExclusionReason {
  /** Additions or changed files past the threshold — a vendor dump or a VCS migration. */
  BulkImport = "bulk_import",
  /** More commits in one day than a person plausibly authors. */
  ImplausibleCadence = "implausible_cadence",
}

// TS-only: the git file modes the Git Data API accepts for a tree blob entry.
/** The file mode a blob committed through the Git Data API carries. */
export enum GitTreeFileMode {
  File = "100644",
  Executable = "100755",
}

// TS-only: the Git Data API's name for the object a tree entry points at.
/** The kind of object one Git Data API tree entry holds. */
export enum GitTreeEntryType {
  Blob = "blob",
}
