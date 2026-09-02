import { computeCompositeScore } from "@/lib/helpers/search/compute-composite-score";
import type { SearchIntent } from "@/lib/schemas";
import type {
  CitedEvidence,
  RerankedCandidate,
  ScoredCandidates,
  SearchClaimVerdict,
  SearchResult,
} from "@/lib/types/search";
import { loadCandidateActivity } from "@/server/services/search/load-candidate-activity";
import { loadClaimVerdicts } from "@/server/services/search/load-claim-verdicts";
import { resolveCitedEvidence } from "@/server/services/search/resolve-cited-evidence";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoreCandidatesInput = {
  candidates: RerankedCandidate[];
  intent: SearchIntent;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Group rows that carry their own candidate id onto the people they belong to. */
function groupByCandidate<TRow extends { candidateProfileId: string }>(
  rows: TRow[],
): Map<string, TRow[]> {
  const grouped = new Map<string, TRow[]>();
  for (const row of rows) {
    grouped.set(row.candidateProfileId, [
      ...(grouped.get(row.candidateProfileId) ?? []),
      row,
    ]);
  }
  return grouped;
}

/** Every link the verdicts for one person rest on, in citation order. */
function selectCitedEvidence(
  verdicts: SearchClaimVerdict[],
  citations: Map<string, CitedEvidence>,
): CitedEvidence[] {
  const cited = verdicts.flatMap((verdict) => [
    ...verdict.citedRepositoryIds,
    ...verdict.citedCommitIds,
  ]);

  return [...new Set(cited)].flatMap((id) => {
    const citation = citations.get(id);
    return citation === undefined ? [] : [citation];
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Weigh the shortlist against evidence, recency, and depth, and return each
 * person with the parts that explain their rank. Nothing here is adjudicated:
 * the verdicts were computed at ingestion and this only reads them.
 */
export async function scoreCandidates(
  input: ScoreCandidatesInput,
): Promise<ScoredCandidates> {
  const candidateProfileIds = input.candidates.map(
    (candidate) => candidate.candidateProfileId,
  );

  // In parallel because neither read informs the other. Citations cannot join
  // them: the ids to resolve are only known once the verdicts have been read.
  const [claimRelevance, activity] = await Promise.all([
    loadClaimVerdicts({ candidateProfileIds, intent: input.intent }),
    loadCandidateActivity({ candidateProfileIds }),
  ]);

  const citations = await resolveCitedEvidence({
    githubRepositoryIds: [
      ...new Set(
        claimRelevance.verdicts.flatMap((verdict) => verdict.citedRepositoryIds),
      ),
    ],
    githubCommitIds: [
      ...new Set(
        claimRelevance.verdicts.flatMap((verdict) => verdict.citedCommitIds),
      ),
    ],
  });

  const verdictsByCandidate = groupByCandidate(claimRelevance.verdicts);
  const activityByCandidate = groupByCandidate(activity);
  // One instant for the whole ranking, so two candidates cannot be decayed
  // against clocks a few milliseconds apart.
  const now = new Date();

  const results: SearchResult[] = input.candidates.map((candidate) => {
    const relevantVerdicts =
      verdictsByCandidate.get(candidate.candidateProfileId) ?? [];

    return {
      ...candidate,
      ...computeCompositeScore({
        rerankScore: candidate.rerankScore,
        relevantVerdicts,
        activity: activityByCandidate.get(candidate.candidateProfileId) ?? [],
        languages: input.intent.languages,
        now,
      }),
      claimVerdicts: relevantVerdicts,
      citedEvidence: selectCitedEvidence(relevantVerdicts, citations),
    };
  });

  return {
    // Tie-broken on id: with no verdicts and no activity, ties are the common
    // case, and without this two identical searches return two different orders.
    results: [...results].sort(
      (left, right) =>
        right.finalScore - left.finalScore ||
        left.candidateProfileId.localeCompare(right.candidateProfileId),
    ),
    relevantClaimCount: claimRelevance.verdicts.length,
  };
}
