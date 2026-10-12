import {
  CODE_EVAL_ISSUE_SEVERITY_WEIGHTS,
  RANKING_CONFIDENCE_THRESHOLDS,
  RANKING_MIN_COHORT,
  RANKING_NOISE_BAND,
  RANKING_TIER_CUTOFFS,
} from "@/lib/constants/ranking";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import {
  CohortUnrankedReason,
  RankingConfidence,
  RankingTier,
  type RankingWeightPreset,
} from "@/lib/enums/ranking";
import { computeMedian } from "@/lib/helpers/common/compute-median";
import { computeEfficiency } from "@/lib/helpers/ranking/compute-efficiency";
import { findCriteriaHealthFlags } from "@/lib/helpers/ranking/find-criteria-health-flags";
import { toEffectiveRankingWeights } from "@/lib/helpers/ranking/ranking-weights";
import type {
  CohortCandidateInput,
  CohortCodeResult,
  CohortEvalPercentile,
  CohortSteeringResult,
  EfficiencyFigures,
  RankedCohort,
  RankedCohortCandidate,
  RankRoleAssessmentCohortInput,
  UnrankedCohortCandidate,
} from "@/lib/types/ranking";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Positive when the left item is better, zero when level. */
type CompareBetter<T> = (left: T, right: T) => number;

/** One candidate's score on one eval, ordered by its comparator. */
type EvalScore<T> = {
  assessmentId: string;
  value: T;
};

/** A candidate with their composite, before ties and tiers are assigned. */
type ScoredCandidate = {
  input: CohortCandidateInput;
  percentiles: CohortEvalPercentile[];
  composite: number;
  unknownShare: number;
  efficiency: EfficiencyFigures;
};

/** A run of candidates the noise band can't separate. */
type TieGroup = {
  start: number;
  members: ScoredCandidate[];
};

/** A Code result reduced to what orders it: level, then weighted issues. */
type CodeScore = {
  level: number;
  weightedIssues: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const IN_FLIGHT_STATUSES: readonly AssessmentEvalRunStatus[] = [
  AssessmentEvalRunStatus.Pending,
  AssessmentEvalRunStatus.Running,
];

/** The Efficiency figures the tie-break reads; minutes and the limit only explain the share. */
const EFFICIENCY_TIE_BREAK_FIGURES = [
  "timeUsedShare",
  "aiSpentUsd",
  "failedTurnShare",
  "wastedAgentShare",
] as const satisfies readonly (keyof EfficiencyFigures)[];

const ORDINAL_RULES = new Intl.PluralRules("en-US", { type: "ordinal" });

const ORDINAL_SUFFIXES: Readonly<Record<Intl.LDMLPluralRule, string>> = {
  zero: "th",
  one: "st",
  two: "nd",
  few: "rd",
  many: "th",
  other: "th",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The first attempt has pinned evals but no run rows until the eval job creates
// them, which reads as running, not as a missing result.
/** Why a submitted candidate can't be ranked yet, or null when they can. */
function toUnrankedReason(
  candidate: CohortCandidateInput,
): CohortUnrankedReason | null {
  const isAwaitingRuns =
    candidate.pinnedEvals.length > 0 && candidate.runs.length === 0;
  if (
    isAwaitingRuns ||
    candidate.runs.some((run) => IN_FLIGHT_STATUSES.includes(run.status))
  ) {
    return CohortUnrankedReason.EvalsRunning;
  }
  if (candidate.code === null && toSteeringScore(candidate.steering) === null) {
    return CohortUnrankedReason.NoEvalResult;
  }
  return null;
}

/** The mean weighted score of the dimensions with a level, or null without one. */
function toSteeringScore(steering: CohortSteeringResult | null): number | null {
  if (steering === null) return null;
  const scores = steering.dimensions.flatMap((dimension) =>
    dimension.level !== null && dimension.weightedScore !== null
      ? [dimension.weightedScore]
      : [],
  );
  if (scores.length === 0) return null;
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

/** A Code issue list's severity-weighted count, or null for a run that predates stored issues. */
function toWeightedIssues(code: CohortCodeResult): number | null {
  return code.issueSeverities === null
    ? null
    : code.issueSeverities.reduce(
        (sum, severity) => sum + CODE_EVAL_ISSUE_SEVERITY_WEIGHTS[severity],
        0,
      );
}

// A run with no stored issues takes its level's median, so not knowing is
// neither rewarded nor punished within the level.
/** Every Code result as a level and a weighted issue count. */
function toCodeScores(
  candidates: readonly CohortCandidateInput[],
): EvalScore<CodeScore>[] {
  const withCode = candidates.flatMap((candidate) =>
    candidate.code === null
      ? []
      : [{ assessmentId: candidate.assessmentId, code: candidate.code }],
  );
  return withCode.map(({ assessmentId, code }) => {
    const known = toWeightedIssues(code);
    const levelMedian = computeMedian(
      withCode.flatMap((entry) => {
        const weighted = toWeightedIssues(entry.code);
        return entry.code.level === code.level && weighted !== null
          ? [weighted]
          : [];
      }),
    );
    return {
      assessmentId,
      value: { level: code.level, weightedIssues: known ?? levelMedian ?? 0 },
    };
  });
}

/** Every usable Steering result as its mean dimension score. */
function toSteeringScores(
  candidates: readonly CohortCandidateInput[],
): EvalScore<number>[] {
  return candidates.flatMap((candidate) => {
    const score = toSteeringScore(candidate.steering);
    return score === null
      ? []
      : [{ assessmentId: candidate.assessmentId, value: score }];
  });
}

/** Each score's percentile among the rest: best 100, worst 0, equals share the average. */
function toPercentiles<T>(
  scores: readonly EvalScore<T>[],
  compareBetter: CompareBetter<T>,
): Map<string, number> {
  const count = scores.length;
  return new Map(
    scores.map((score) => {
      if (count <= 1) return [score.assessmentId, 50];
      const comparisons = scores.map((other) =>
        compareBetter(score.value, other.value),
      );
      const below = comparisons.filter((result) => result > 0).length;
      const equal = comparisons.filter((result) => result === 0).length;
      return [
        score.assessmentId,
        (100 * (below + 0.5 * (equal - 1))) / (count - 1),
      ];
    }),
  );
}

/** Each eval's percentiles across the cohort, for the evals scored on enough candidates. */
function toEvalPercentiles(
  candidates: readonly CohortCandidateInput[],
): Map<AssessmentEval, Map<string, number>> {
  const codeScores = toCodeScores(candidates);
  const steeringScores = toSteeringScores(candidates);
  const scoredCounts: Record<AssessmentEval, number> = {
    [AssessmentEval.Code]: codeScores.length,
    [AssessmentEval.Steering]: steeringScores.length,
  };
  const percentilesByEval: Record<AssessmentEval, () => Map<string, number>> = {
    [AssessmentEval.Code]: () =>
      toPercentiles(
        codeScores,
        (left, right) =>
          left.level - right.level ||
          right.weightedIssues - left.weightedIssues,
      ),
    [AssessmentEval.Steering]: () =>
      toPercentiles(steeringScores, (left, right) => left - right),
  };

  return new Map(
    Object.values(AssessmentEval)
      .filter((entry) => scoredCounts[entry] >= RANKING_MIN_COHORT)
      .map((entry) => [entry, percentilesByEval[entry]()]),
  );
}

/** How much of one eval's evidence was unknown for a candidate, 0–1. */
function toEvalUnknownShare(
  candidate: CohortCandidateInput,
  entry: AssessmentEval,
  hasPercentile: boolean,
): number {
  if (!hasPercentile) return 1;
  if (entry === AssessmentEval.Code) return 0;
  const steering = candidate.steering;
  if (steering === null || steering.isCostCapReached) return 1;
  const unknown = steering.dimensions.reduce(
    (sum, dimension) => sum + dimension.unknown,
    0,
  );
  const total = steering.dimensions.reduce(
    (sum, dimension) => sum + dimension.counted + dimension.unknown,
    0,
  );
  return total > 0 ? unknown / total : 1;
}

/** A candidate's percentiles, composite and unknown share over the evals that counted. */
function toScoredCandidate(
  candidate: CohortCandidateInput,
  percentilesByEval: Map<AssessmentEval, Map<string, number>>,
  preset: RankingWeightPreset,
): ScoredCandidate | null {
  const rankedOn = [...percentilesByEval.keys()];
  const percentiles = rankedOn.flatMap((entry) => {
    const percentile = percentilesByEval
      .get(entry)
      ?.get(candidate.assessmentId);
    return percentile === undefined ? [] : [{ eval: entry, percentile }];
  });
  if (percentiles.length === 0) return null;

  const compositeWeights = toEffectiveRankingWeights(
    preset,
    percentiles.map((entry) => entry.eval),
  );
  const composite = compositeWeights.reduce(
    (sum, weight) =>
      sum +
      weight.weight *
        (percentiles.find((entry) => entry.eval === weight.eval)?.percentile ??
          0),
    0,
  );
  const unknownShare = toEffectiveRankingWeights(preset, rankedOn).reduce(
    (sum, weight) =>
      sum +
      weight.weight *
        toEvalUnknownShare(
          candidate,
          weight.eval,
          percentiles.some((entry) => entry.eval === weight.eval),
        ),
    0,
  );

  return {
    input: candidate,
    percentiles,
    composite,
    unknownShare,
    efficiency: computeEfficiency(candidate.efficiency),
  };
}

// Anchored on the leader, so groups don't chain: C joins A's group only within
// A's distance, and a group ends at the first candidate outside it.
/** Composite-ordered candidates split into tie groups by the noise band. */
function groupTies(ordered: readonly ScoredCandidate[]): TieGroup[] {
  return ordered.reduce<TieGroup[]>((groups, candidate, index) => {
    const current = groups.at(-1);
    const leader = current?.members[0];
    const tieDistance =
      leader === undefined
        ? 0
        : RANKING_NOISE_BAND *
          (1 + Math.max(leader.unknownShare, candidate.unknownShare));
    const isTied =
      leader !== undefined &&
      leader.composite - candidate.composite <= tieDistance;
    if (current !== undefined && isTied) {
      return [
        ...groups.slice(0, -1),
        { ...current, members: [...current.members, candidate] },
      ];
    }
    return [...groups, { start: index + 1, members: [candidate] }];
  }, []);
}

/** The tier for a position, from the share of the cohort ranked above it. */
function toTier(position: number, cohortSize: number): RankingTier {
  const shareAbove = (position - 1) / cohortSize;
  return (
    RANKING_TIER_CUTOFFS.find((cutoff) => shareAbove < cutoff.maxShareAbove)
      ?.tier ?? RankingTier.Weak
  );
}

/** The confidence an unknown share reads at. */
function toConfidence(unknownShare: number): RankingConfidence {
  return (
    RANKING_CONFIDENCE_THRESHOLDS.find(
      (threshold) => unknownShare < threshold.maxUnknownShare,
    )?.confidence ?? RankingConfidence.Low
  );
}

// Each figure is a cohort percentile with the lower raw value better, then
// averaged over the figures the candidate has; null when none is known.
/** Each candidate's Efficiency score for the tie-break, keyed by assessment id. */
function toEfficiencyScores(
  candidates: readonly ScoredCandidate[],
): Map<string, number | null> {
  const percentilesByFigure = EFFICIENCY_TIE_BREAK_FIGURES.map((figure) =>
    toPercentiles(
      candidates.flatMap((candidate) => {
        const value = candidate.efficiency[figure];
        return value === null
          ? []
          : [{ assessmentId: candidate.input.assessmentId, value }];
      }),
      (left, right) => right - left,
    ),
  );
  return new Map(
    candidates.map((candidate) => {
      const known = percentilesByFigure.flatMap((percentiles) => {
        const percentile = percentiles.get(candidate.input.assessmentId);
        return percentile === undefined ? [] : [percentile];
      });
      return [
        candidate.input.assessmentId,
        known.length === 0
          ? null
          : known.reduce((sum, value) => sum + value, 0) / known.length,
      ];
    }),
  );
}

/** A group's members by Efficiency, no known figure last, then composite, then id. */
function orderWithinGroup(
  members: readonly ScoredCandidate[],
  efficiencyScores: Map<string, number | null>,
): ScoredCandidate[] {
  return members.toSorted((left, right) => {
    const leftScore = efficiencyScores.get(left.input.assessmentId) ?? null;
    const rightScore = efficiencyScores.get(right.input.assessmentId) ?? null;
    if (leftScore !== rightScore) {
      if (leftScore === null) return 1;
      if (rightScore === null) return -1;
      return rightScore - leftScore;
    }
    return (
      right.composite - left.composite ||
      left.input.assessmentId.localeCompare(right.input.assessmentId)
    );
  });
}

/** The evals whose result on the candidate is out of date. */
function toStaleEvals(candidate: CohortCandidateInput): AssessmentEval[] {
  return candidate.runs
    .filter(
      (run) =>
        run.status === AssessmentEvalRunStatus.Completed &&
        (run.isPromptStale || run.isUpstreamChanged),
    )
    .map((run) => run.eval);
}

// A tie group shares its starting rank and its leader's tier, so it never
// straddles a line; Efficiency only orders candidates within a group.
/** A role assessment's submitted candidates, ranked into tiers by the preset's weights. */
export function rankRoleAssessmentCohort(
  input: RankRoleAssessmentCohortInput,
): RankedCohort {
  const triaged = input.candidates.map((candidate) => ({
    candidate,
    reason: toUnrankedReason(candidate),
  }));
  const rankable = triaged.flatMap((entry) =>
    entry.reason === null ? [entry.candidate] : [],
  );
  const notYetRanked = triaged.flatMap((entry): UnrankedCohortCandidate[] =>
    entry.reason === null
      ? []
      : [
          {
            assessmentId: entry.candidate.assessmentId,
            roleCandidateId: entry.candidate.roleCandidateId,
            reason: entry.reason,
          },
        ],
  );
  if (rankable.length < RANKING_MIN_COHORT) {
    return {
      isRanked: false,
      scoredCount: rankable.length,
      unranked: notYetRanked,
    };
  }

  // A candidate whose only result is on an eval that dropped out has nothing to
  // rank on, which reads the same as having no result.
  const percentilesByEval = toEvalPercentiles(rankable);
  const scored = rankable.flatMap((candidate) => {
    const result = toScoredCandidate(
      candidate,
      percentilesByEval,
      input.preset,
    );
    return result === null ? [] : [result];
  });
  const scoredIds = new Set(scored.map((entry) => entry.input.assessmentId));
  const unranked: UnrankedCohortCandidate[] = [
    ...notYetRanked,
    ...rankable
      .filter((candidate) => !scoredIds.has(candidate.assessmentId))
      .map((candidate) => ({
        assessmentId: candidate.assessmentId,
        roleCandidateId: candidate.roleCandidateId,
        reason: CohortUnrankedReason.NoEvalResult,
      })),
  ];
  if (scored.length < RANKING_MIN_COHORT) {
    return { isRanked: false, scoredCount: scored.length, unranked };
  }

  const ordered = scored.toSorted(
    (left, right) =>
      right.composite - left.composite ||
      left.input.assessmentId.localeCompare(right.input.assessmentId),
  );
  const efficiencyScores = toEfficiencyScores(scored);
  const candidates: RankedCohortCandidate[] = groupTies(ordered).flatMap(
    (group) =>
      orderWithinGroup(group.members, efficiencyScores).map((member) => ({
        assessmentId: member.input.assessmentId,
        roleCandidateId: member.input.roleCandidateId,
        tier: toTier(group.start, ordered.length),
        rank: group.start,
        isTied: group.members.length > 1,
        composite: member.composite,
        percentiles: member.percentiles,
        unknownShare: member.unknownShare,
        confidence: toConfidence(member.unknownShare),
        efficiency: member.efficiency,
        staleEvals: toStaleEvals(member.input),
      })),
  );

  return {
    isRanked: true,
    rankedOn: [...percentilesByEval.keys()],
    candidates,
    unranked,
    criteriaHealth: findCriteriaHealthFlags(scored.map((entry) => entry.input)),
  };
}

/** A ranked candidate's position as "3rd", or "joint 1st" when it shares the place. */
export function describeCohortRank({
  rank,
  isTied,
}: RankedCohortCandidate): string {
  const position = `${rank}${ORDINAL_SUFFIXES[ORDINAL_RULES.select(rank)]}`;
  return isTied ? `joint ${position}` : position;
}
