import type {
  GithubImportBatchStatus,
  GithubImportItemStatus,
} from "@/lib/enums/imports";
import type { GithubSyncStatus } from "@/lib/enums/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A login imported as a new candidate profile. */
type ImportedGithubLoginOutcome = {
  status: GithubImportItemStatus.Imported;
  candidateProfileId: string;
};

/** A login already on the platform under an earlier import or signup. */
type SkippedGithubLoginOutcome = {
  status: GithubImportItemStatus.Skipped;
  candidateProfileId: string;
};

/** A login that could not be imported, and whether trying again could help. */
type FailedGithubLoginOutcome = {
  status: GithubImportItemStatus.Failed;
  error: string;
  isRetryable: boolean;
};

/** The outcomes resolution can reach on reads alone, before anything is written. */
export type UnimportableCandidateOutcome =
  | SkippedGithubLoginOutcome
  | FailedGithubLoginOutcome;

/** What importing one GitHub login resolved to. */
export type ImportGithubLoginOutcome =
  | ImportedGithubLoginOutcome
  | SkippedGithubLoginOutcome
  | FailedGithubLoginOutcome;

// Split from the write so the GitHub round trip happens outside the
// transaction: holding a pooled connection across a network call, once per
// item, would starve the pool to prevent a rare orphan.
/** A login resolved against GitHub, before anything has been written. */
export type ResolvedImportCandidate =
  | {
      isImportable: true;
      login: string;
      githubUserNodeId: string;
      githubUserDatabaseId: string;
      displayName: string;
      avatarUrl: string | null;
    }
  | { isImportable: false; outcome: UnimportableCandidateOutcome };

/** How far one import item has got, read before a retried attempt redoes it. */
export type ImportItemProgress = {
  status: GithubImportItemStatus | null;
  candidateProfileId: string | null;
};

/** A queued item the fan-out has yet to process. */
export type PendingImportItem = {
  id: string;
  login: string;
};

// Narrowed to null rather than cast, so a pgEnum value with no TS member surfaces
// as unknown instead of a string masquerading as the enum.
/** One import batch as the admin batch list and detail screens summarize it. */
export type ImportBatchSummary = {
  id: string;
  status: GithubImportBatchStatus | null;
  note: string | null;
  isSearchableOnImport: boolean;
  totalCount: number;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  createdByUserId: string | null;
  /** Null when the batch outlived the staff account that submitted it. */
  createdByName: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
};

/** One item within a batch, joined to the profile and sync status it produced. */
export type ImportBatchItemDetail = {
  id: string;
  login: string;
  status: GithubImportItemStatus | null;
  error: string | null;
  isRetryable: boolean;
  candidateProfileId: string | null;
  candidateDisplayName: string | null;
  githubSyncStatus: GithubSyncStatus | null;
  /** Why ingestion failed, which the import item's own error never holds. */
  githubSyncError: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
};

/** A batch plus every item within it, for the admin detail screen. */
export type ImportBatchDetail = {
  batch: ImportBatchSummary;
  items: ImportBatchItemDetail[];
};
