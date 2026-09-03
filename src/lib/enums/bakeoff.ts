// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// One member per check the runner computes, so the report iterates this rather
// than hand-listing names beside a record that can grow without them.
/** A single measured property of one model's adjudication behaviour. */
export enum BakeoffGate {
  /** Share of answers where every cited ordinal resolved to a row. */
  OrdinalRangeValidity = "ordinal_range_validity",
  /** Share of answers whose verdict required a citation and resolved to none. */
  UncitedRequiredVerdict = "uncited_required_verdict",
  /** Dropped numbers that would have resolved in the other namespace. */
  NamespaceConfusion = "namespace_confusion",
  /** Share of answers that cited correctly without a correction turn. */
  FirstAttemptCitation = "first_attempt_citation",
  /** Share of cited answers whose rationale names a cited repository. */
  RationaleGrounding = "rationale_grounding",
  /** Share of answers citing more of the bundle than selecting could justify. */
  CitationShotgunning = "citation_shotgunning",
  /** Share of gradeable answers contradicting a claim that was not contradicted. */
  FalseContradicted = "false_contradicted",
  /** Share of answers matching the fixture's primary expected verdict. */
  ExactAccuracy = "exact_accuracy",
  /** Share of answers matching the expected verdict or an accepted alternative. */
  AcceptableAccuracy = "acceptable_accuracy",
}
