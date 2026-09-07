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
