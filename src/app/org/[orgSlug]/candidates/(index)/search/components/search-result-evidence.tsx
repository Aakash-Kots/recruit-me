import { CandidateCardMatchReason } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-card-match-reason";
import { CandidateCardRepositories } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-card-repositories";
import { CandidateCardSection } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-card-section";
import { CandidateDetailEvidenceLinks } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-detail-evidence-links";
import { CandidateDetailVerdicts } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-detail-verdicts";
import { SCORE_BREAKDOWN_TERM_LABELS } from "@/lib/constants/search";
import { ScoreBreakdownTerm } from "@/lib/enums/search";
import type { SearchTerminalResult } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchResultEvidenceProps = {
  /** Matches the row toggle's aria-controls, so the disclosure is announced. */
  id: string;
  result: SearchTerminalResult;
};

type SearchScoreBreakdownLineProps = {
  result: SearchTerminalResult;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Four decimals, because this is where the question is why #3 sits above #4.
function SearchScoreBreakdownLine({ result }: SearchScoreBreakdownLineProps) {
  return (
    <div className="flex flex-col gap-1">
      <p className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs">
        {Object.values(ScoreBreakdownTerm).map((term) => {
          const value = result.scoreBreakdown[term];
          return (
            <span key={term} className="text-muted-foreground">
              {SCORE_BREAKDOWN_TERM_LABELS[term].toLowerCase()}{" "}
              <b className="text-foreground font-semibold">
                {value > 0 ? "+" : ""}
                {value.toFixed(4)}
              </b>
            </span>
          );
        })}
        <span className="text-muted-foreground">
          ={" "}
          <b className="text-foreground font-semibold">
            {result.finalScore.toFixed(4)}
          </b>
        </span>
      </p>
      <p className="text-muted-foreground text-xs">The parts sum to the total.</p>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Inline under its row rather than in a drawer, so `close N` still points at
// something next to the person it describes.
/** Everything behind "Show evidence": the arithmetic, every claim, and its sources. */
export function SearchResultEvidence({ id, result }: SearchResultEvidenceProps) {
  return (
    <div
      id={id}
      className="bg-muted/30 border-border flex flex-col gap-5 border-t px-4 py-4 sm:pl-16"
    >
      <SearchScoreBreakdownLine result={result} />

      {result.claimVerdicts.length > 0 ? (
        <CandidateCardSection title="All claims">
          <CandidateDetailVerdicts verdicts={result.claimVerdicts} />
        </CandidateCardSection>
      ) : null}

      {result.citedEvidence.length > 0 ? (
        <CandidateCardSection title="Cited evidence">
          <CandidateDetailEvidenceLinks citedEvidence={result.citedEvidence} />
        </CandidateCardSection>
      ) : null}

      {result.matchedChunks.length > 0 ? (
        <CandidateCardSection title="Why this match">
          <CandidateCardMatchReason chunks={result.matchedChunks} />
        </CandidateCardSection>
      ) : null}

      {result.repositories.length > 0 ? (
        <CandidateCardSection title="Repositories">
          <CandidateCardRepositories repositories={result.repositories} />
        </CandidateCardSection>
      ) : null}
    </div>
  );
}
