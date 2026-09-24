import { toSearchTerminalRepository } from "@/lib/helpers/search/to-search-terminal-repository";
import { toSearchTerminalVerdict } from "@/lib/helpers/search/to-search-terminal-verdict";
import type { CandidateEvidence } from "@/lib/types/candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { readAdjudicatedClaimVerdicts } from "@/server/services/search/helpers";
import { loadCandidateActivity } from "@/server/services/search/load-candidate-activity";
import { loadCandidateRepositories } from "@/server/services/search/load-candidate-repositories";
import { resolveCitedEvidence } from "@/server/services/search/resolve-cited-evidence";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCandidateEvidenceInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Read back rather than recomputed: the verdicts and repositories are the ones
// search already produced, so a workspace page costs no model call and no reranker.
/** One candidate's adjudicated verdicts, repositories and the rows those verdicts cite. */
export async function loadCandidateEvidence({
  candidateProfileId,
  database = dbRead,
}: LoadCandidateEvidenceInput): Promise<CandidateEvidence> {
  const candidateProfileIds = [candidateProfileId];
  const [verdicts, activity] = await Promise.all([
    readAdjudicatedClaimVerdicts({ candidateProfileIds, database }),
    loadCandidateActivity({ candidateProfileIds }),
  ]);

  const [citedEvidence, repositories] = await Promise.all([
    resolveCitedEvidence({
      githubRepositoryIds: verdicts.flatMap(
        (verdict) => verdict.citedRepositoryIds,
      ),
      githubCommitIds: verdicts.flatMap((verdict) => verdict.citedCommitIds),
    }),
    loadCandidateRepositories({
      candidateProfileIds,
      githubRepositoryIds: [
        ...new Set(activity.map((window) => window.githubRepositoryId)),
      ],
      // Nothing on a workspace page was matched by a query, so the card renders
      // the candidate's repositories plainly rather than query-first.
      matchedGithubRepositoryIds: [],
    }),
  ]);

  return {
    verdicts: verdicts.map(toSearchTerminalVerdict),
    repositories: repositories.map(toSearchTerminalRepository),
    citedEvidence: [...citedEvidence.values()],
  };
}
