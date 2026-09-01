import { INNGEST_EVENT_GITHUB_ACCOUNT_INGEST } from "@/lib/constants/inngest-events";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RequestGithubAccountIngestionInput = {
  userId: string;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The day-keyed id caps resyncs at one per candidate per day. It does not bound
// concurrency — the function's `singleton` config does that — because two sends
// either side of midnight produce two ids minutes apart.
/** Enqueue a GitHub ingestion for a user, deduplicated to once per day. */
export async function requestGithubAccountIngestion(
  input: RequestGithubAccountIngestionInput,
): Promise<void> {
  const profile = await ensureCandidateProfile({ userId: input.userId });
  const day = new Date().toISOString().slice(0, 10);

  await inngest.send({
    id: `github-ingest-${profile.id}-${day}`,
    name: INNGEST_EVENT_GITHUB_ACCOUNT_INGEST,
    data: { candidateProfileId: profile.id },
  });
}
