import {
  GithubImportBatchStatus,
  GithubImportItemStatus,
} from "@/lib/enums/imports";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Display copy for each batch status, shown on the admin batch list. */
export const GITHUB_IMPORT_BATCH_STATUS_LABELS: Record<
  GithubImportBatchStatus,
  string
> = {
  [GithubImportBatchStatus.Pending]: "Queued",
  [GithubImportBatchStatus.Running]: "Running",
  [GithubImportBatchStatus.Completed]: "Completed",
  [GithubImportBatchStatus.Failed]: "Failed to start",
};

/** Display copy for each item outcome, shown on the admin batch detail screen. */
export const GITHUB_IMPORT_ITEM_STATUS_LABELS: Record<
  GithubImportItemStatus,
  string
> = {
  [GithubImportItemStatus.Pending]: "Queued",
  [GithubImportItemStatus.Running]: "Importing",
  [GithubImportItemStatus.Imported]: "Imported",
  [GithubImportItemStatus.Skipped]: "Already on platform",
  [GithubImportItemStatus.Failed]: "Failed",
};

// The item lifecycle in one place. Both the fan-out's listing and the outcome
// writer's guard read these, so "what counts as finished" cannot drift between
// the query that picks work up and the write that closes it.
/** Item statuses that still have work outstanding. */
export const UNFINISHED_IMPORT_ITEM_STATUSES: readonly GithubImportItemStatus[] =
  [GithubImportItemStatus.Pending, GithubImportItemStatus.Running];

/** Item statuses that will not change again without an explicit retry. */
export const TERMINAL_IMPORT_ITEM_STATUSES: readonly GithubImportItemStatus[] = [
  GithubImportItemStatus.Imported,
  GithubImportItemStatus.Skipped,
  GithubImportItemStatus.Failed,
];

// A batch here is mid-flight: a run either has not started or is still going,
// and starting or resuming one must not act on a batch outside these.
/** Batch statuses that mean a run is expected to be or become active. */
export const ACTIVE_IMPORT_BATCH_STATUSES: readonly GithubImportBatchStatus[] = [
  GithubImportBatchStatus.Pending,
  GithubImportBatchStatus.Running,
];

// A batch works ten items then pauses, and ingestion continues after the batch
// itself completes, so the screens poll rather than render one stale snapshot.
/** How often the import screens re-read a batch that is still progressing. */
export const IMPORT_PROGRESS_REFRESH_MS = 5_000;
