import { CandidateCardScoreBreakdown } from "@/app/org/[orgSlug]/search/components/candidate-card-score-breakdown";
import { CandidateCardSection } from "@/app/org/[orgSlug]/search/components/candidate-card-section";
import { CandidateDetailEvidenceLinks } from "@/app/org/[orgSlug]/search/components/candidate-detail-evidence-links";
import { CandidateDetailVerdicts } from "@/app/org/[orgSlug]/search/components/candidate-detail-verdicts";
import type { SearchTerminalResult } from "@/lib/schemas";
import { Separator } from "@/shadcn-components/separator";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardDetailsProps = {
  /** Matches the header button's aria-controls, so the disclosure is announced. */
  id: string;
  result: SearchTerminalResult;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Expanded inline, under the person it describes, rather than in a drawer: the
// buffer is append-only, so a panel would strand this dozens of lines from its
// card and `close N` would stop meaning anything.
/** Everything behind `open N`: the full claims, their sources, and the arithmetic. */
export function CandidateCardDetails({ id, result }: CandidateCardDetailsProps) {
  return (
    <div id={id} className="flex flex-col gap-4">
      <Separator />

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

      <CandidateCardSection title="Score">
        <CandidateCardScoreBreakdown
          finalScore={result.finalScore}
          breakdown={result.scoreBreakdown}
        />
      </CandidateCardSection>
    </div>
  );
}
