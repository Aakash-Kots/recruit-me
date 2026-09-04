import { SCORE_BREAKDOWN_TERM_LABELS } from "@/lib/constants/search";
import { ScoreBreakdownTerm } from "@/lib/enums/search";
import type { ScoreBreakdown } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardScoreBreakdownProps = {
  finalScore: number;
  breakdown: ScoreBreakdown;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Four decimals here and a rounded token on the card face: this is the only
// place where the exact numbers are the point, because the question the
// expansion answers is why #3 sits above #4 rather than how good #3 is.
/** Every weighted term behind one rank, in the precision that makes them add up. */
export function CandidateCardScoreBreakdown({
  finalScore,
  breakdown,
}: CandidateCardScoreBreakdownProps) {
  return (
    <div className="flex flex-col gap-1">
      <dl className="flex flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-sm font-medium">Total</dt>
          <dd className="font-mono text-sm">{finalScore.toFixed(4)}</dd>
        </div>

        {Object.values(ScoreBreakdownTerm).map((term) => (
          <div
            key={term}
            className="text-muted-foreground flex items-baseline justify-between gap-4"
          >
            <dt className="text-sm">{SCORE_BREAKDOWN_TERM_LABELS[term]}</dt>
            <dd className="font-mono text-sm">{breakdown[term].toFixed(4)}</dd>
          </div>
        ))}
      </dl>

      <p className="text-muted-foreground text-xs">The parts sum to the total.</p>
    </div>
  );
}
