import { ScoreBreakdownTerm } from "@/lib/enums/search";
import type { SearchScoreBarSegment } from "@/lib/types/search-terminal";
import type { ScoreBreakdown } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const POSITIVE_TERMS: readonly ScoreBreakdownTerm[] = [
  ScoreBreakdownTerm.Relevance,
  ScoreBreakdownTerm.Evidence,
  ScoreBreakdownTerm.Recency,
  ScoreBreakdownTerm.Depth,
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The track is a full score of 1, so bars compare across rows; it only stretches
// when the terms together exceed 1, which keeps every share within the bar.
/** Split a score breakdown into bar segments: positive terms, the penalty, then the unfilled track. */
export function buildScoreBarSegments(
  breakdown: ScoreBreakdown,
): SearchScoreBarSegment[] {
  const positive = POSITIVE_TERMS.map((term) => ({
    term,
    value: Math.max(0, breakdown[term]),
  }));
  const penalty = Math.abs(breakdown[ScoreBreakdownTerm.ContradictionPenalty]);
  const filled =
    positive.reduce((sum, segment) => sum + segment.value, 0) + penalty;
  const scale = Math.max(1, filled);

  return [
    ...positive.map(({ term, value }) => ({ term, share: value / scale })),
    {
      term: ScoreBreakdownTerm.ContradictionPenalty,
      share: penalty / scale,
    },
    { term: null, share: (scale - filled) / scale },
  ].filter((segment) => segment.share > 0);
}
