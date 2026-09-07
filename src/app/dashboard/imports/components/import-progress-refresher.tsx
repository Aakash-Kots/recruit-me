"use client";

import { ACTIVE_IMPORT_BATCH_STATUSES, IMPORT_PROGRESS_REFRESH_MS } from "@/lib/constants/imports";
import type { ImportBatchSummary } from "@/lib/types/imports";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ImportProgressRefresherProps = {
  batches: ImportBatchSummary[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Renders nothing: the list is a server component, and this is the client
// boundary that lets a running batch's counts advance without a manual reload.
/** Re-read the batch list while any batch is still running. */
export function ImportProgressRefresher({
  batches,
}: ImportProgressRefresherProps) {
  const hasRunningBatch = batches.some(
    (batch) =>
      batch.status !== null &&
      ACTIVE_IMPORT_BATCH_STATUSES.includes(batch.status),
  );
  useAutoRefresh(hasRunningBatch, IMPORT_PROGRESS_REFRESH_MS);

  return null;
}
