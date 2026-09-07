import type { IngestSourceSummary } from "@/lib/types/candidate-profile";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Shared by every workflow that gates on it, so two call sites cannot drift on
// what "nothing to do" means.
/** Whether any downstream ingest step could change something for this profile. */
export function hasIngestWork(summary: IngestSourceSummary): boolean {
  return (
    summary.hasClaims ||
    summary.hasRepositories ||
    summary.hasResumeContent ||
    summary.hasChunks
  );
}
