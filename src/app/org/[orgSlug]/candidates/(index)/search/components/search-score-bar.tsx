import { SCORE_BREAKDOWN_TERM_LABELS } from "@/lib/constants/search";
import { ScoreBreakdownTerm } from "@/lib/enums/search";
import { cn } from "@/lib/helpers/common/cn";
import { buildScoreBarSegments } from "@/lib/helpers/search/build-score-bar-segments";
import type { ScoreBreakdown } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchScoreBarProps = {
  finalScore: number;
  breakdown: ScoreBreakdown;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCORE_BAR_TERM_CLASSES: Record<ScoreBreakdownTerm, string> = {
  [ScoreBreakdownTerm.Relevance]: "bg-chart-4",
  [ScoreBreakdownTerm.Evidence]: "bg-chart-3",
  [ScoreBreakdownTerm.Recency]: "bg-chart-2",
  [ScoreBreakdownTerm.Depth]: "bg-chart-1",
  [ScoreBreakdownTerm.ContradictionPenalty]: "bg-status-red",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Two decimals on the face; the evidence section has the four that add up.
/** A result's score over a stacked bar of the terms behind it. */
export function SearchScoreBar({ finalScore, breakdown }: SearchScoreBarProps) {
  const description = Object.values(ScoreBreakdownTerm)
    .map(
      (term) =>
        `${SCORE_BREAKDOWN_TERM_LABELS[term]} ${breakdown[term].toFixed(2)}`,
    )
    .join(" · ");

  return (
    <div className="flex w-full min-w-28 flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">Score</span>
        <b className="font-mono text-sm font-semibold tabular-nums">
          {finalScore.toFixed(2)}
        </b>
      </div>
      <div
        title={description}
        className="bg-muted flex h-1.5 w-full overflow-hidden rounded-full"
      >
        {buildScoreBarSegments(breakdown).map((segment) => (
          <span
            key={segment.term ?? "track"}
            style={{ flexGrow: segment.share }}
            className={cn(
              "basis-0",
              segment.term === null ? "" : SCORE_BAR_TERM_CLASSES[segment.term],
            )}
          />
        ))}
      </div>
      <span className="sr-only">{description}</span>
    </div>
  );
}

/** The key to the score bars' colours, shown once under the results. */
export function SearchScoreLegend() {
  return (
    <ul
      role="list"
      aria-hidden
      className="text-muted-foreground flex list-none flex-wrap gap-x-4 gap-y-1 px-0.5 text-xs"
    >
      {Object.values(ScoreBreakdownTerm).map((term) => (
        <li key={term} className="flex items-center gap-1.5">
          <i className={cn("size-2 rounded-sm", SCORE_BAR_TERM_CLASSES[term])} />
          {term === ScoreBreakdownTerm.ContradictionPenalty
            ? "Contradiction penalty"
            : SCORE_BREAKDOWN_TERM_LABELS[term]}
        </li>
      ))}
    </ul>
  );
}
