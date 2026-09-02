// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Keyed to ScoreBreakdown's own field names, so the breakdown renders by
// iterating this enum rather than by hand-listing five strings beside a type
// that can change without them.
/** The weighted terms that sum to a candidate's composite score. */
export enum ScoreBreakdownTerm {
  Relevance = "relevance",
  Evidence = "evidence",
  Recency = "recency",
  Depth = "depth",
  ContradictionPenalty = "contradictionPenalty",
}
