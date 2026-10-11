// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `ranking_weight_preset` pgEnum in schema.ts.
/** How a role assessment weighs its evals when it ranks a cohort. */
export enum RankingWeightPreset {
  Balanced = "balanced",
  ShippingFocused = "shipping_focused",
  SeniorOwnership = "senior_ownership",
}

/** Which band of a ranked cohort a candidate falls in, best first. */
export enum RankingTier {
  Top = "top",
  Strong = "strong",
  Mixed = "mixed",
  Weak = "weak",
}

/** How much of a candidate's ranking rests on evidence the evals could read. */
export enum RankingConfidence {
  High = "high",
  Medium = "medium",
  Low = "low",
}

/** Why a submitted candidate sits outside the ranking. */
export enum CohortUnrankedReason {
  EvalsRunning = "evals_running",
  NoEvalResult = "no_eval_result",
}

/** Which way a success criterion fails to tell candidates apart. */
export enum CriteriaHealthKind {
  MostlyMissed = "mostly_missed",
  MostlyMet = "mostly_met",
}
