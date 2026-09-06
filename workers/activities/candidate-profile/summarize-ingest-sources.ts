import type { IngestSourceSummary } from "@/lib/types/candidate-profile";
import { summarizeIngestSources } from "@/server/services/candidate-profile/summarize-ingest-sources";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeIngestSourcesActivityInput = {
  candidateProfileId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// No toInngestError, unlike the github and claims activities: this reads rows
// and every way it can fail is worth retrying.
/** Read what a profile holds, so a workflow can skip work that cannot exist. */
export async function executeSummarizeIngestSourcesActivity(
  input: SummarizeIngestSourcesActivityInput,
): Promise<IngestSourceSummary> {
  return summarizeIngestSources({
    candidateProfileId: input.candidateProfileId,
  });
}
