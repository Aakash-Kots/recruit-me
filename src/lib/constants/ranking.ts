import {
  AssessmentEval,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import {
  CohortUnrankedReason,
  RankingConfidence,
  RankingTier,
  RankingWeightPreset,
} from "@/lib/enums/ranking";
import type {
  RankingConfidenceThreshold,
  RankingTierCutoff,
  RankingWeights,
} from "@/lib/types/ranking";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// 07's starting weights for the evals that exist; Outcome and Ownership join the
// table when they do. Weights are renormalised over the evals a cohort has.
/** Each preset's weight per eval. */
export const RANKING_WEIGHT_PRESETS: Readonly<
  Record<RankingWeightPreset, RankingWeights>
> = {
  [RankingWeightPreset.Balanced]: {
    [AssessmentEval.Code]: 0.25,
    [AssessmentEval.Steering]: 0.25,
  },
  [RankingWeightPreset.ShippingFocused]: {
    [AssessmentEval.Code]: 0.2,
    [AssessmentEval.Steering]: 0.2,
  },
  [RankingWeightPreset.SeniorOwnership]: {
    [AssessmentEval.Code]: 0.3,
    [AssessmentEval.Steering]: 0.2,
  },
};

/** Presets in the order the picker and the wizard list them. */
export const RANKING_WEIGHT_PRESET_ORDER: readonly RankingWeightPreset[] = [
  RankingWeightPreset.Balanced,
  RankingWeightPreset.ShippingFocused,
  RankingWeightPreset.SeniorOwnership,
];

/** What each preset reads as. */
export const RANKING_WEIGHT_PRESET_LABELS: Readonly<
  Record<RankingWeightPreset, string>
> = {
  [RankingWeightPreset.Balanced]: "Balanced",
  [RankingWeightPreset.ShippingFocused]: "Shipping-focused",
  [RankingWeightPreset.SeniorOwnership]: "Senior / ownership",
};

/** One line on what each preset favours, for the wizard. */
export const RANKING_WEIGHT_PRESET_DESCRIPTIONS: Readonly<
  Record<RankingWeightPreset, string>
> = {
  [RankingWeightPreset.Balanced]: "Every eval counts about equally.",
  [RankingWeightPreset.ShippingFocused]: "Leans on whether the work got done.",
  [RankingWeightPreset.SeniorOwnership]:
    "Leans on code quality and owning the work.",
};

/** Fewest scored candidates a cohort, or one eval within it, needs before it ranks. */
export const RANKING_MIN_COHORT = 5;

/** How far apart, in composite points, two candidates can be and still tie. */
export const RANKING_NOISE_BAND = 5;

/** Tiers by the share of the cohort ranked above; anyone past the last is Weak. */
export const RANKING_TIER_CUTOFFS: readonly RankingTierCutoff[] = [
  { tier: RankingTier.Top, maxShareAbove: 0.15 },
  { tier: RankingTier.Strong, maxShareAbove: 0.5 },
  { tier: RankingTier.Mixed, maxShareAbove: 0.8 },
];

/** Tiers in lane order, best first. */
export const RANKING_TIER_ORDER: readonly RankingTier[] = [
  RankingTier.Top,
  RankingTier.Strong,
  RankingTier.Mixed,
  RankingTier.Weak,
];

/** Lanes that open as cards; the rest fold to a line of names. */
export const RANKING_OPEN_TIERS: readonly RankingTier[] = [
  RankingTier.Top,
  RankingTier.Strong,
];

/** What each tier's lane is headed. */
export const RANKING_TIER_LABELS: Readonly<Record<RankingTier, string>> = {
  [RankingTier.Top]: "Top tier",
  [RankingTier.Strong]: "Strong",
  [RankingTier.Mixed]: "Mixed",
  [RankingTier.Weak]: "Weak",
};

/** Confidence by unknown share; anything past the last is Low. */
export const RANKING_CONFIDENCE_THRESHOLDS: readonly RankingConfidenceThreshold[] =
  [
    { confidence: RankingConfidence.High, maxUnknownShare: 0.15 },
    { confidence: RankingConfidence.Medium, maxUnknownShare: 0.4 },
  ];

/** What each confidence reads as. */
export const RANKING_CONFIDENCE_LABELS: Readonly<
  Record<RankingConfidence, string>
> = {
  [RankingConfidence.High]: "High confidence",
  [RankingConfidence.Medium]: "Medium confidence",
  [RankingConfidence.Low]: "Low confidence",
};

/** How many of the three confidence dots each confidence fills. */
export const RANKING_CONFIDENCE_DOTS: Readonly<
  Record<RankingConfidence, number>
> = {
  [RankingConfidence.High]: 3,
  [RankingConfidence.Medium]: 2,
  [RankingConfidence.Low]: 1,
};

/** What each unranked reason reads as on a card. */
export const COHORT_UNRANKED_REASON_LABELS: Readonly<
  Record<CohortUnrankedReason, string>
> = {
  [CohortUnrankedReason.EvalsRunning]: "Evals running",
  [CohortUnrankedReason.NoEvalResult]: "No eval result",
};

/** How much one Code issue of each severity counts in the within-level order. */
export const CODE_EVAL_ISSUE_SEVERITY_WEIGHTS: Readonly<
  Record<CodeEvalIssueSeverity, number>
> = {
  [CodeEvalIssueSeverity.High]: 3,
  [CodeEvalIssueSeverity.Medium]: 1,
  [CodeEvalIssueSeverity.Low]: 0.25,
};

/** Fewest counted verdicts on a criterion before its health is judged. */
export const CRITERIA_HEALTH_MIN_CANDIDATES = 5;

/** Share of counted verdicts missed at which a criterion is flagged as almost never met. */
export const CRITERIA_HEALTH_MISSED_SHARE = 0.9;

/** Share of counted verdicts met at which a criterion is flagged as almost always met. */
export const CRITERIA_HEALTH_MET_SHARE = 0.95;

/** Most criteria-health flags the cohort view shows. */
export const CRITERIA_HEALTH_MAX_FLAGS = 3;
