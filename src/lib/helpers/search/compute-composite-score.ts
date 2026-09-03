import {
  SEARCH_CONTRADICTION_PENALTY_CAP,
  SEARCH_CONTRADICTION_PENALTY_PER_CLAIM,
  SEARCH_DEPTH_QUARTERS_PER_REPOSITORY_CAP,
  SEARCH_DEPTH_TARGET_QUARTERS,
  SEARCH_EVIDENCE_SATURATION_CLAIMS,
  SEARCH_RECENCY_HALF_LIFE_DAYS,
  SEARCH_WEIGHT_DEPTH,
  SEARCH_WEIGHT_EVIDENCE,
  SEARCH_WEIGHT_RECENCY,
  SEARCH_WEIGHT_RELEVANCE,
  VERDICT_WEIGHTS,
} from "@/lib/constants/search";
import { ClaimVerdict } from "@/lib/enums/claims";
import type {
  CandidateActivityWindow,
  CompositeScore,
  CompositeScoreInput,
  SearchClaimVerdict,
} from "@/lib/types/search";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_DAY = 86_400_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Keep the activity that speaks to this query, or all of it when nothing was named. */
function selectRelevantActivity(
  activity: CandidateActivityWindow[],
  languages: string[],
): CandidateActivityWindow[] {
  if (languages.length === 0) return activity;

  return activity.filter((window) =>
    window.languages.some((language) => languages.includes(language)),
  );
}

// Decays on relevant activity, not overall activity — otherwise a prolific
// JavaScript developer reads as "recent" for a Rust query.
/** Exponential decay on the most recent relevant quarter, in 0..1. */
function computeRecencyScore(
  activity: CandidateActivityWindow[],
  now: Date,
): number {
  if (activity.length === 0) return 0;

  const latest = Math.max(
    ...activity.map((window) => window.occurredAt.getTime()),
  );
  // Git author dates are supplied by the committer, so a future-dated commit is
  // possible and would otherwise decay to more than 1.
  const ageDays = Math.max(0, (now.getTime() - latest) / MILLISECONDS_PER_DAY);

  return Math.exp((-Math.LN2 * ageDays) / SEARCH_RECENCY_HALF_LIFE_DAYS);
}

// Twelve months of steady commits to one project is stronger evidence than the
// same commit count in a weekend, so the unit is distinct quarters. Saturating
// per repository is what stops one megarepo carrying a whole profile.
/** Sustained relevant contribution, capped per repository, in 0..1. */
function computeDepthScore(activity: CandidateActivityWindow[]): number {
  const quartersByRepository = new Map<string, Set<string>>();
  for (const window of activity) {
    const quarters =
      quartersByRepository.get(window.githubRepositoryId) ?? new Set<string>();
    quarters.add(window.windowKey);
    quartersByRepository.set(window.githubRepositoryId, quarters);
  }

  const cappedQuarters = [...quartersByRepository.values()].reduce(
    (total, quarters) =>
      total + Math.min(quarters.size, SEARCH_DEPTH_QUARTERS_PER_REPOSITORY_CAP),
    0,
  );

  return Math.min(1, cappedQuarters / SEARCH_DEPTH_TARGET_QUARTERS);
}

/** Weighted verdict strength over relevant claims, saturating at the ceiling. */
function computeEvidenceScore(verdicts: SearchClaimVerdict[]): number {
  const weighted = verdicts.reduce(
    (total, verdict) =>
      total +
      VERDICT_WEIGHTS[verdict.verdict] *
        Math.min(1, Math.max(0, verdict.confidence)),
    0,
  );

  return Math.min(1, weighted / SEARCH_EVIDENCE_SATURATION_CLAIMS);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Combine a candidate's signals into one score and the parts that explain it.
 * Every term but the contradiction penalty is additive and non-negative, so a
 * candidate we could not verify is unranked on that term rather than downranked.
 */
export function computeCompositeScore(
  input: CompositeScoreInput,
): CompositeScore {
  const relevantActivity = selectRelevantActivity(
    input.activity,
    input.languages,
  );

  const contradictedClaimIds = input.relevantVerdicts
    .filter((verdict) => verdict.verdict === ClaimVerdict.Contradicted)
    .map((verdict) => verdict.profileClaimId);

  const scoreBreakdown = {
    relevance:
      SEARCH_WEIGHT_RELEVANCE * Math.min(1, Math.max(0, input.rerankScore)),
    evidence: SEARCH_WEIGHT_EVIDENCE * computeEvidenceScore(input.relevantVerdicts),
    recency:
      SEARCH_WEIGHT_RECENCY * computeRecencyScore(relevantActivity, input.now),
    depth: SEARCH_WEIGHT_DEPTH * computeDepthScore(relevantActivity),
    // Negative so the parts sum to the whole without a sign convention a reader
    // has to remember. Capped, so no candidate is buried by one contradiction.
    contradictionPenalty: -Math.min(
      SEARCH_CONTRADICTION_PENALTY_CAP,
      contradictedClaimIds.length * SEARCH_CONTRADICTION_PENALTY_PER_CLAIM,
    ),
  };

  const rawScore =
    scoreBreakdown.relevance +
    scoreBreakdown.evidence +
    scoreBreakdown.recency +
    scoreBreakdown.depth +
    scoreBreakdown.contradictionPenalty;

  // The breakdown sums to the raw score by construction; it sums to finalScore
  // only where the penalty did not drive the total below zero.
  return {
    finalScore: Math.max(0, rawScore),
    scoreBreakdown,
    contradictedClaimIds,
  };
}
