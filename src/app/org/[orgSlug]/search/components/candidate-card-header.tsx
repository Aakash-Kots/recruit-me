"use client";

import { CaretDown } from "@phosphor-icons/react/ssr";
import { ShortlistControl } from "@/app/org/[orgSlug]/search/components/shortlist-control";
import { buildCandidateFacts } from "@/lib/helpers/search/build-candidate-facts";
import type { SearchTerminalResult } from "@/lib/schemas";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import type { ShortlistContext } from "@/lib/types/pipelines";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardHeaderProps = {
  result: SearchTerminalResult;
  ordinal: number;
  /** True for the signed-in user's own profile, which search does not exclude. */
  isViewer: boolean;
  isDetailsOpen: boolean;
  /** The id of the expansion this header's button controls. */
  detailsId: string;
  shortlist: ShortlistContext;
  /** The pipelines this person is already in, as the card knows them. */
  leads: CandidateLeadSummary[];
  onToggleDetails: () => void;
  onShortlisted: (lead: CandidateLeadSummary) => void;
};

type CandidateCardFactsProps = {
  result: SearchTerminalResult;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Renders nothing rather than a placeholder when there is nothing to say. An
// em-dash where a headline would go reads as a broken card; an absent row reads
// as a person who has not filled that in.
function CandidateCardFacts({ result }: CandidateCardFactsProps) {
  const facts = buildCandidateFacts(result);
  if (facts.length === 0) return null;

  return (
    <p className="text-muted-foreground text-sm text-pretty">
      {facts.join(" · ")}
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rank is the headline and the score is a muted aside, because ordering within
// one run is the real claim: the weights behind finalScore are hand-tuned, so a
// percentage would assert a calibration that does not exist yet.
/** A candidate's name, rank, and the one line of facts we can stand behind. */
export function CandidateCardHeader({
  result,
  ordinal,
  isViewer,
  isDetailsOpen,
  detailsId,
  shortlist,
  leads,
  onToggleDetails,
  onShortlisted,
}: CandidateCardHeaderProps) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        {/* A heading, because heading navigation is how screen-reader users
            actually skim a list of candidates. */}
        <h3 className="min-w-0">
          <button
            type="button"
            aria-expanded={isDetailsOpen}
            aria-controls={detailsId}
            onClick={onToggleDetails}
            className="group flex w-full cursor-pointer items-baseline gap-2 text-left"
          >
            {/* The visible gutter is also the hint that `open 3` exists — it
                teaches the command by being the thing you click. */}
            <span className="text-muted-foreground font-mono text-sm">
              [{ordinal}]
            </span>
            <span className="group-hover:text-primary truncate font-medium transition-colors">
              {result.name}
            </span>
            {isViewer ? (
              <span className="text-muted-foreground text-sm">(you)</span>
            ) : null}
            <CaretDown
              aria-hidden
              className={`size-3.5 shrink-0 transition-transform ${isDetailsOpen ? "rotate-180" : ""}`}
            />
          </button>
        </h3>

        {/* Outside the button, so the accessible name stays "3 Dana Okafor"
            rather than trailing a number nobody asked to have read out. */}
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-muted-foreground font-mono text-sm">
            {result.finalScore.toFixed(2)} fit
          </span>

          {/* Offered on your own card too, for the same reason search returns
              you at all: with one profile in the corpus, nothing else is testable. */}
          <ShortlistControl
            candidateProfileId={result.candidateProfileId}
            shortlist={shortlist}
            leads={leads}
            onShortlisted={onShortlisted}
          />
        </div>
      </div>

      <CandidateCardFacts result={result} />
    </div>
  );
}
