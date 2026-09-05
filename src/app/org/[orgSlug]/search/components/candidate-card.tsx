"use client";

import { CandidateCardDetails } from "@/app/org/[orgSlug]/search/components/candidate-card-details";
import { CandidateCardHeader } from "@/app/org/[orgSlug]/search/components/candidate-card-header";
import { CandidateCardMatchReason } from "@/app/org/[orgSlug]/search/components/candidate-card-match-reason";
import { CandidateCardRepositories } from "@/app/org/[orgSlug]/search/components/candidate-card-repositories";
import { CandidateCardSection } from "@/app/org/[orgSlug]/search/components/candidate-card-section";
import { CandidateCardVerdicts } from "@/app/org/[orgSlug]/search/components/candidate-card-verdicts";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import type { ShortlistContext } from "@/lib/types/pipelines";
import type { TerminalResultLine } from "@/lib/types/search-terminal";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardProps = {
  line: TerminalResultLine;
  isDetailsOpen: boolean;
  /** True for the signed-in user's own profile, which search does not exclude. */
  isViewer: boolean;
  shortlist: ShortlistContext;
  onToggleDetails: (lineId: string) => void;
  onShortlist: (lineId: string, lead: CandidateLeadSummary) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The one font-sans island on a font-mono page: the prompt and the log are a
// terminal, but a person is not a log line, and reading their work in a
// fixed-width column costs more than the aesthetic is worth.
/** One ranked person, sectioned so a reader can find one fact without reading all of them. */
export function CandidateCard({
  line,
  isDetailsOpen,
  isViewer,
  shortlist,
  onToggleDetails,
  onShortlist,
}: CandidateCardProps) {
  const detailsId = `${line.id}:details`;

  return (
    <Card className="font-sans">
      <CardContent className="flex flex-col gap-5">
        <CandidateCardHeader
          result={line.result}
          ordinal={line.ordinal}
          isViewer={isViewer}
          isDetailsOpen={isDetailsOpen}
          detailsId={detailsId}
          shortlist={shortlist}
          leads={line.leads}
          onToggleDetails={() => onToggleDetails(line.id)}
          onShortlisted={(lead) => onShortlist(line.id, lead)}
        />

        {line.result.matchedChunks.length > 0 ? (
          <CandidateCardSection title="Why this match">
            <CandidateCardMatchReason chunks={line.result.matchedChunks} />
          </CandidateCardSection>
        ) : null}

        <CandidateCardSection title="Verified claims">
          <CandidateCardVerdicts
            verdicts={line.result.claimVerdicts}
            ordinal={line.ordinal}
          />
        </CandidateCardSection>

        {line.result.repositories.length > 0 ? (
          <CandidateCardSection title="Repositories">
            <CandidateCardRepositories repositories={line.result.repositories} />
          </CandidateCardSection>
        ) : null}

        {isDetailsOpen ? (
          <CandidateCardDetails id={detailsId} result={line.result} />
        ) : null}
      </CardContent>
    </Card>
  );
}
