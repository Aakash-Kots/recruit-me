import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import type {
  AssessmentEval,
  AssessmentEvalRunStatus,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import type {
  AssessmentCollectionReason,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import type {
  CohortUnrankedReason,
  CriteriaHealthKind,
  RankingConfidence,
  RankingTier,
  RankingWeightPreset,
} from "@/lib/enums/ranking";
import type { CriterionVerdict } from "@/lib/enums/success-criteria";
import type { CaptureMetricValues } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Configuration */
// /////////////////////////////////////////////

/** Each eval's weight under one preset, before renormalising over the evals a cohort has. */
export type RankingWeights = Readonly<Record<AssessmentEval, number>>;

/** A tier and the share of the cohort ranked above a candidate it stops at. */
export type RankingTierCutoff = {
  tier: RankingTier;
  /** A candidate with fewer than this share of the cohort above them is in the tier. */
  maxShareAbove: number;
};

/** A confidence and the unknown share it stops at. */
export type RankingConfidenceThreshold = {
  confidence: RankingConfidence;
  /** A candidate whose unknown share is under this reads at this confidence. */
  maxUnknownShare: number;
};

/** One eval's weight once a preset is renormalised over the evals that exist. */
export type EffectiveRankingWeight = {
  eval: AssessmentEval;
  weight: number;
};

// /////////////////////////////////////////////
/* Efficiency */
// /////////////////////////////////////////////

/** An attempt's timing, spend and frozen session metrics, read for Efficiency. */
export type EfficiencyInput = {
  format: AssessmentFormat;
  timeLimitMinutes: number | null;
  startedAt: Date | null;
  submittedAt: Date;
  collectionReason: AssessmentCollectionReason | null;
  aiKeyProviders: AiKeyProvider[];
  aiSpentNanoUsd: number;
  /** The frozen metrics of the session record Steering graded; null when there is none. */
  metrics: CaptureMetricValues | null;
};

/** What an attempt cost to get its result, each figure null when unknown. */
export type EfficiencyFigures = {
  /** Share of the time limit used, 0–1; a time-expired attempt used all of it. */
  timeUsedShare: number | null;
  minutesUsed: number | null;
  timeLimitMinutes: number | null;
  aiSpentUsd: number | null;
  /** Failed and interrupted turns over prompts. */
  failedTurnShare: number | null;
  /** Reverted agent lines over every agent line. */
  wastedAgentShare: number | null;
};

/** An attempt's start, submission and limit, for the minutes it used. */
export type ToMinutesUsedInput = {
  startedAt: Date | null;
  submittedAt: Date;
  timeLimitMinutes: number | null;
};

// /////////////////////////////////////////////
/* Cohort inputs */
// /////////////////////////////////////////////

/** One eval's run on a candidate's submitted head, with whether its result is out of date. */
export type CohortEvalRun = {
  eval: AssessmentEval;
  status: AssessmentEvalRunStatus;
  isPromptStale: boolean;
  isUpstreamChanged: boolean;
};

/** A completed Code run's level and its issues' severities; null severities predate stored issues. */
export type CohortCodeResult = {
  level: number;
  issueSeverities: CodeEvalIssueSeverity[] | null;
};

/** One Steering dimension's level and the incident counts behind it. */
export type CohortSteeringDimension = {
  key: string;
  level: number | null;
  weightedScore: number | null;
  counted: number;
  unknown: number;
};

/** A completed Steering run's dimensions and whether it stopped at the cost cap. */
export type CohortSteeringResult = {
  dimensions: CohortSteeringDimension[];
  isCostCapReached: boolean;
};

/** One Code verdict on a success criterion, keyed by the criterion's pinned text. */
export type CohortCriterionVerdict = {
  text: string;
  verdict: CriterionVerdict;
};

/** One collected attempt's ranking inputs; the candidate's name and avatar come from the grid row. */
export type CohortCandidateInput = {
  assessmentId: string;
  roleCandidateId: string;
  /** The evals pinned onto the attempt at issue. */
  pinnedEvals: AssessmentEval[];
  /** The runs on the submitted head; empty until the eval job creates them. */
  runs: CohortEvalRun[];
  /** Null unless Code completed with a level. */
  code: CohortCodeResult | null;
  /** Null unless Steering completed. */
  steering: CohortSteeringResult | null;
  efficiency: EfficiencyInput;
  criterionVerdicts: CohortCriterionVerdict[];
};

/** A cohort and the preset to weigh its evals by. */
export type RankRoleAssessmentCohortInput = {
  candidates: CohortCandidateInput[];
  preset: RankingWeightPreset;
};

// /////////////////////////////////////////////
/* Ranked cohort */
// /////////////////////////////////////////////

/** One eval's percentile for a candidate, 100 the cohort's best. */
export type CohortEvalPercentile = {
  eval: AssessmentEval;
  percentile: number;
};

/** One ranked candidate, in lane order. */
export type RankedCohortCandidate = {
  assessmentId: string;
  roleCandidateId: string;
  tier: RankingTier;
  /** The tie group's starting position, 1 the best. */
  rank: number;
  isTied: boolean;
  composite: number;
  percentiles: CohortEvalPercentile[];
  unknownShare: number;
  confidence: RankingConfidence;
  efficiency: EfficiencyFigures;
  /** Evals whose result was graded on an older prompt or profile, or before an upstream re-run. */
  staleEvals: AssessmentEval[];
};

/** A submitted candidate left out of the ranking, and why. */
export type UnrankedCohortCandidate = {
  assessmentId: string;
  roleCandidateId: string;
  reason: CohortUnrankedReason;
};

/** A success criterion nearly every ranked candidate missed, or nearly every one met. */
export type CriteriaHealthFlag = {
  text: string;
  kind: CriteriaHealthKind;
  /** Met, partly met and missed verdicts; not applicable and unverified are left out. */
  countedCount: number;
  metCount: number;
  missedCount: number;
};

/** A cohort large enough to rank. */
export type RankedCohortResult = {
  isRanked: true;
  /** The evals that counted toward the composite, in catalog order. */
  rankedOn: AssessmentEval[];
  candidates: RankedCohortCandidate[];
  unranked: UnrankedCohortCandidate[];
  criteriaHealth: CriteriaHealthFlag[];
};

/** A cohort too small to rank, which shows levels instead. */
export type UnrankedCohortResult = {
  isRanked: false;
  /** Candidates with a usable result, the count the minimum is measured against. */
  scoredCount: number;
  unranked: UnrankedCohortCandidate[];
};

/** A role assessment's cohort, ranked or not yet. */
export type RankedCohort = RankedCohortResult | UnrankedCohortResult;
